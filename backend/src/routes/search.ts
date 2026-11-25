/**
 * Search routes - Protected
 */
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { searchEmails } from '../services/elasticsearch.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

/**
 * GET /api/search?q=&status=&limit=&offset=
 * Search emails using Elasticsearch
 */
router.get('/', async (req, res) => {
  try {
    const userId = req.user!.id;
    
    const schema = z.object({
      q: z.string().optional(),
      status: z.enum(['scheduled', 'processing', 'sent', 'failed', 'rate_limited']).optional(),
      limit: z.coerce.number().min(1).max(100).default(20),
      offset: z.coerce.number().min(0).default(0),
    });

    const params = schema.parse(req.query);

    const result = await searchEmails({
      userId,
      query: params.q,
      status: params.status,
      limit: params.limit,
      offset: params.offset,
    });

    return res.json({
      emails: result.emails.map((email: any) => ({
        id: email.id,
        recipient: email.recipient,
        subject: email.subject,
        bodyPreview: email.body.substring(0, 150),
        senderEmail: email.senderEmail,
        scheduledAt: email.scheduledAt,
        sentAt: email.sentAt,
        status: email.status,
      })),
      pagination: {
        total: result.total,
        limit: params.limit,
        offset: params.offset,
        hasMore: params.offset + params.limit < result.total,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid parameters', details: error.errors });
    }
    console.error('Search error:', error);
    return res.status(500).json({ error: 'Search failed' });
  }
});

export default router;
