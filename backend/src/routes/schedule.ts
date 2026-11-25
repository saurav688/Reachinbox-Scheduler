import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { scheduleEmails } from '../controllers/scheduleController.js';

export const scheduleRouter = Router();

// Require authentication for scheduling
scheduleRouter.use(requireAuth);

/**
 * POST /api/schedule
 * Schedule a batch of emails
 * 
 * Body:
 * - senderId: string (cuid)
 * - recipients: string[] (email addresses)
 * - subject: string
 * - body: string
 * - scheduledStart: string (ISO 8601 datetime)
 * - delayBetweenEmails: number (milliseconds)
 * - hourlyLimit: number (emails per hour per sender)
 */
scheduleRouter.post('/schedule', scheduleEmails);
