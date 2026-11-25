/**
 * Email management routes - Protected
 */
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { prisma } from '../config/db.js';
import { emailService } from '../services/emailService.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

/**
 * GET /api/emails?status=&limit=&offset=
 * List emails with pagination and filtering
 */
router.get('/', async (req, res) => {
  try {
    const userId = req.user!.id;
    
    const schema = z.object({
      status: z.enum(['scheduled', 'processing', 'sent', 'failed', 'rate_limited']).optional(),
      limit: z.coerce.number().min(1).max(100).default(20),
      offset: z.coerce.number().min(0).default(0),
    });

    const params = schema.parse(req.query);

    const where: any = { userId };
    if (params.status) {
      where.status = params.status;
    }

    const [emails, total] = await Promise.all([
      prisma.email.findMany({
        where,
        include: {
          sender: {
            select: {
              email: true,
            },
          },
        },
        orderBy: { scheduledAt: 'desc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.email.count({ where }),
    ]);

    return res.json({
      emails: emails.map((email) => ({
        id: email.id,
        recipient: email.recipient,
        subject: email.subject,
        bodyPreview: email.body.substring(0, 150),
        senderEmail: email.sender.email,
        scheduledAt: email.scheduledAt.toISOString(),
        sentAt: email.sentAt?.toISOString() || null,
        status: email.status,
        batchId: email.batchId,
        error: email.error,
      })),
      pagination: {
        total,
        limit: params.limit,
        offset: params.offset,
        hasMore: params.offset + params.limit < total,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid parameters', details: error.errors });
    }
    console.error('List emails error:', error);
    return res.status(500).json({ error: 'Failed to list emails' });
  }
});

/**
 * GET /api/emails/counts
 * Get email counts by status
 */
router.get('/counts', async (req, res) => {
  try {
    const userId = req.user!.id;
    const counts = await emailService.getEmailCounts(userId);
    
    res.json({
      scheduled: counts.scheduled + counts.rateLimited, // Include rate-limited in scheduled
      sent: counts.sent,
      failed: counts.failed,
      processing: counts.processing,
    });
  } catch (error) {
    console.error('Get counts error:', error);
    res.status(500).json({ error: 'Failed to get email counts' });
  }
});

/**
 * GET /api/emails/:id
 * Get individual email details
 */
router.get('/:id', async (req, res) => {
  try {
    const userId = req.user!.id;
    const emailId = req.params.id;

    const email = await prisma.email.findFirst({
      where: {
        id: emailId,
        userId, // Enforce ownership
      },
      include: {
        sender: {
          select: {
            email: true,
          },
        },
      },
    });

    if (!email) {
      return res.status(404).json({ error: 'Email not found' });
    }

    return res.json({
      id: email.id,
      recipient: email.recipient,
      subject: email.subject,
      body: email.body, // Full body for detail view
      senderEmail: email.sender.email,
      scheduledAt: email.scheduledAt.toISOString(),
      sentAt: email.sentAt?.toISOString() || null,
      status: email.status,
      batchId: email.batchId,
      error: email.error,
      attempts: email.attempts,
      hourlyLimit: email.hourlyLimit,
      delayBetweenEmails: email.delayBetweenEmails,
    });
  } catch (error) {
    console.error('Get email error:', error);
    return res.status(500).json({ error: 'Failed to get email' });
  }
});

export default router;
