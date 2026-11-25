/**
 * Elasticsearch service for email search
 */
import { Client } from '@elastic/elasticsearch';
import { env } from '../config/env.js';

const client = new Client({
  node: env.ELASTICSEARCH_URL,
});

const INDEX_NAME = 'emails';

export interface EmailDocument {
  id: string;
  userId: string;
  senderId: string;
  senderEmail: string;
  recipient: string;
  subject: string;
  body: string;
  status: string;
  scheduledAt: string;
  sentAt: string | null;
  createdAt: string;
}

/**
 * Initialize Elasticsearch index with mappings
 */
export async function initializeIndex(): Promise<void> {
  try {
    const indexExists = await client.indices.exists({ index: INDEX_NAME });

    if (!indexExists) {
      await client.indices.create({
        index: INDEX_NAME,
        body: {
          mappings: {
            properties: {
              id: { type: 'keyword' },
              userId: { type: 'keyword' },
              senderId: { type: 'keyword' },
              senderEmail: { type: 'keyword' },
              recipient: { type: 'keyword' },
              subject: { type: 'text' },
              body: { type: 'text' },
              status: { type: 'keyword' },
              scheduledAt: { type: 'date' },
              sentAt: { type: 'date' },
              createdAt: { type: 'date' },
            },
          },
        },
      });
      console.log('✅ Elasticsearch index created');
    }
  } catch (error) {
    console.error('❌ Failed to initialize Elasticsearch index:', error);
    // Don't throw - Elasticsearch should not block application startup
  }
}

/**
 * Index an email document
 */
export async function indexEmail(email: EmailDocument): Promise<void> {
  try {
    await client.index({
      index: INDEX_NAME,
      id: email.id,
      document: email,
    });
  } catch (error) {
    console.error('Failed to index email:', error);
    // Don't throw - Elasticsearch failures should not block SMTP
  }
}

/**
 * Update email document status
 */
export async function updateEmailStatus(
  emailId: string,
  status: string,
  sentAt?: Date,
): Promise<void> {
  try {
    const doc: any = { status };
    if (sentAt) {
      doc.sentAt = sentAt.toISOString();
    }

    await client.update({
      index: INDEX_NAME,
      id: emailId,
      doc,
    });
  } catch (error) {
    console.error('Failed to update email status in Elasticsearch:', error);
  }
}

/**
 * Search emails
 */
export async function searchEmails(params: {
  userId: string;
  query?: string;
  status?: string;
  limit?: number;
  offset?: number;
}): Promise<{ emails: any[]; total: number }> {
  try {
    const must: any[] = [{ term: { userId: params.userId } }];

    if (params.status) {
      must.push({ term: { status: params.status } });
    }

    if (params.query) {
      // Support both exact matches and partial searches
      must.push({
        bool: {
          should: [
            // Exact match on recipient (highest priority)
            {
              term: {
                recipient: {
                  value: params.query.toLowerCase(),
                  boost: 3.0,
                },
              },
            },
            // Wildcard match on recipient (for partial email matching)
            {
              wildcard: {
                recipient: {
                  value: `*${params.query.toLowerCase()}*`,
                  boost: 2.0,
                },
              },
            },
            // Full-text search on subject and body
            {
              multi_match: {
                query: params.query,
                fields: ['subject^2', 'body', 'senderEmail'],
                type: 'best_fields',
                operator: 'or',
                fuzziness: 'AUTO',
              },
            },
          ],
          minimum_should_match: 1,
        },
      });
    }

    const response = await client.search({
      index: INDEX_NAME,
      body: {
        query: {
          bool: { must },
        },
        sort: [{ scheduledAt: { order: 'desc' } }],
        from: params.offset || 0,
        size: params.limit || 20,
      },
    });

    const emails = response.hits.hits.map((hit: any) => hit._source);
    const total = typeof response.hits.total === 'object' 
      ? (response.hits.total.value || 0)
      : (response.hits.total || 0);

    return { emails, total };
  } catch (error) {
    console.error('Elasticsearch search error:', error);
    // Return empty results on error rather than throwing
    return { emails: [], total: 0 };
  }
}

/**
 * Backfill existing emails from database
 */
export async function backfillEmails(): Promise<{ indexed: number; errors: number }> {
  try {
    const { prisma } = await import('../config/db.js');
    
    const emails = await prisma.email.findMany({
      include: {
        sender: {
          select: { email: true },
        },
      },
      take: 10000, // Backfill in batches
    });

    let indexed = 0;
    let errors = 0;

    for (const email of emails) {
      try {
        await indexEmail({
          id: email.id,
          userId: email.userId,
          senderId: email.senderId,
          senderEmail: email.sender.email,
          recipient: email.recipient,
          subject: email.subject,
          body: email.body,
          status: email.status,
          scheduledAt: email.scheduledAt.toISOString(),
          sentAt: email.sentAt?.toISOString() || null,
          createdAt: email.createdAt.toISOString(),
        });
        indexed++;
      } catch (error) {
        errors++;
      }
    }

    console.log(`✅ Backfilled ${indexed} emails to Elasticsearch (${errors} errors)`);
    return { indexed, errors };
  } catch (error) {
    console.error('Backfill error:', error);
    return { indexed: 0, errors: 0 };
  }
}

/**
 * Check Elasticsearch health
 */
export async function checkHealth(): Promise<boolean> {
  try {
    await client.ping();
    return true;
  } catch (error) {
    return false;
  }
}

export { client as elasticsearchClient };
