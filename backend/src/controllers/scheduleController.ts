import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { schedulerService } from '../services/schedulerService.js';
import { prisma } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

/**
 * Zod schema for schedule email request
 */
const scheduleEmailSchema = z.object({
  senderId: z.string().cuid('Invalid sender ID'),
  recipients: z
    .array(z.string().email('Invalid email address'))
    .min(1, 'At least one recipient required')
    .max(1000, 'Maximum 1000 recipients per batch'),
  subject: z.string().min(1, 'Subject is required').max(998, 'Subject too long'),
  body: z.string().min(1, 'Email body is required'),
  scheduledStart: z.string().datetime('Invalid datetime format'),
  delayBetweenEmails: z
    .number()
    .int()
    .min(0, 'Delay must be non-negative')
    .max(60000, 'Maximum delay is 60 seconds'),
  hourlyLimit: z
    .number()
    .int()
    .min(1, 'Hourly limit must be at least 1')
    .max(1000, 'Maximum hourly limit is 1000'),
});

export type ScheduleEmailInput = z.infer<typeof scheduleEmailSchema>;

/**
 * POST /api/schedule
 * Schedule a batch of emails
 */
export async function scheduleEmails(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    // Validate request body
    const input = scheduleEmailSchema.parse(req.body);

    // Get authenticated user (Phase 4 OAuth)
    const userId = req.user!.id;

    // Verify sender exists and belongs to user
    const sender = await prisma.sender.findFirst({
      where: {
        id: input.senderId,
        userId, // Enforce ownership
      },
    });

    if (!sender) {
      throw new AppError(404, 'Sender not found or access denied');
    }

    // Remove duplicate recipients (case-insensitive)
    const uniqueRecipients = Array.from(
      new Set(input.recipients.map(email => email.toLowerCase())),
    );

    if (uniqueRecipients.length !== input.recipients.length) {
      console.warn(`Removed ${input.recipients.length - uniqueRecipients.length} duplicate recipients`);
    }

    // Parse scheduled start time
    const scheduledStart = new Date(input.scheduledStart);

    // Validate scheduled time is in the future
    if (scheduledStart <= new Date()) {
      throw new AppError(400, 'Scheduled start time must be in the future');
    }

    // Schedule the emails
    const result = await schedulerService.scheduleEmails({
      userId,
      senderId: input.senderId,
      recipients: uniqueRecipients,
      subject: input.subject,
      body: input.body,
      scheduledStart,
      delayBetweenEmails: input.delayBetweenEmails,
      hourlyLimit: input.hourlyLimit,
    });

    res.status(201).json({
      success: true,
      batchId: result.batchId,
      scheduled: result.scheduled,
      failed: result.failed,
      message: `Scheduled ${result.scheduled} emails`,
      details: result.details,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: error.errors,
      });
      return;
    }
    next(error);
  }
}
