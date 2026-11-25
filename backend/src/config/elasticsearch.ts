import { Client } from '@elastic/elasticsearch';
import { env } from './env.js';

export const elasticsearch = new Client({
  node: env.ELASTICSEARCH_URL,
});

export async function connectElasticsearch(): Promise<void> {
  try {
    const health = await elasticsearch.cluster.health();
    console.log(`✅ Elasticsearch connected (status: ${health.status})`);
  } catch (error) {
    console.error('❌ Elasticsearch connection failed:', error);
    throw error;
  }
}

export async function disconnectElasticsearch(): Promise<void> {
  await elasticsearch.close();
  console.log('Elasticsearch disconnected');
}

export async function ensureEmailsIndex(): Promise<void> {
  const indexName = 'emails';
  
  const exists = await elasticsearch.indices.exists({ index: indexName });
  
  if (!exists) {
    await elasticsearch.indices.create({
      index: indexName,
      body: {
        mappings: {
          properties: {
            id: { type: 'keyword' },
            userId: { type: 'keyword' },
            senderId: { type: 'keyword' },
            recipient: { type: 'text' },
            subject: { type: 'text' },
            body: { type: 'text' },
            scheduledAt: { type: 'date' },
            sentAt: { type: 'date' },
            status: { type: 'keyword' },
            batchId: { type: 'keyword' },
            createdAt: { type: 'date' },
          },
        },
      },
    });
    console.log('✅ Emails index created');
  }
}
