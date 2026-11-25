/**
 * Sender management routes - Protected
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { prisma } from '../config/db.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

/**
 * GET /api/senders
 * List available sender accounts for authenticated user
 */
router.get('/', async (req, res) => {
  try {
    const userId = req.user!.id;

    const senders = await prisma.sender.findMany({
      where: { userId },
      select: {
        id: true,
        email: true,
        smtpHost: true,
        smtpPort: true,
        createdAt: true,
      },
      orderBy: { email: 'asc' },
    });

    res.json({
      senders: senders.map((sender) => ({
        id: sender.id,
        email: sender.email,
        smtpHost: sender.smtpHost,
        smtpPort: sender.smtpPort,
        createdAt: sender.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('List senders error:', error);
    res.status(500).json({ error: 'Failed to list senders' });
  }
});

export default router;
