import { prisma } from '../config/db.js';
import { EmailStatus } from '../types/queue.js';

export interface EmailRecord {
  id: string;
  userId: string;
  senderId: string;
  recipient: string;
  subject: string;
  body: string;
  scheduledAt: Date;
  sentAt: Date | null;
  status: string;
  error: string | null;
  batchId: string | null;
  attempts: number;
  delayBetweenEmails: number;
  hourlyLimit: number;
  createdAt: Date;
}

export interface CreateEmailData {
  userId: string;
  senderId: string;
  recipient: string;
  subject: string;
  body: string;
  scheduledAt: Date;
  batchId?: string;
  delayBetweenEmails: number;
  hourlyLimit: number;
}

export interface UpdateEmailStatus {
  status: EmailStatus;
  sentAt?: Date;
  error?: string;
  messageId?: string;
  attempts?: number;
}

/**
 * Result of atomic claim attempt
 */
export interface ClaimResult {
  success: boolean;
  email?: EmailRecord;
  reason?: string;
}

export class EmailService {
  /**
   * Create a new email record in the database
   */
  async createEmail(data: CreateEmailData): Promise<EmailRecord> {
    return await prisma.email.create({
      data: {
        userId: data.userId,
        senderId: data.senderId,
        recipient: data.recipient,
        subject: data.subject,
        body: data.body,
        scheduledAt: data.scheduledAt,
        batchId: data.batchId || null,
        status: 'scheduled',
        attempts: 0,
        delayBetweenEmails: data.delayBetweenEmails,
        hourlyLimit: data.hourlyLimit,
      },
    });
  }

  /**
   * Atomically claim an email for processing
   * Returns ClaimResult with success status and email data if successful
   * 
   * SAFE TRANSITIONS:
   * - scheduled -> processing: OK (normal claim)
   * - processing -> processing: SKIP (already claimed, possibly by another worker)
   * - sent -> *: SKIP (already sent, never resend)
   * - failed -> *: SKIP (permanent failure, no retry)
   * - rate_limited -> processing: OK (retry after rate limit delay)
   * 
   * This prevents duplicate sends even if a job is retried
   */
  async claimEmailForProcessing(emailId: string): Promise<ClaimResult> {
    // Fetch current state first
    const email = await prisma.email.findUnique({
      where: { id: emailId },
    });

    if (!email) {
      return {
        success: false,
        reason: 'Email not found in database',
      };
    }

    // Check current status
    if (email.status === 'sent') {
      return {
        success: false,
        reason: 'Email already sent (never resend)',
      };
    }

    if (email.status === 'failed') {
      return {
        success: false,
        reason: 'Email permanently failed (no retry)',
      };
    }

    if (email.status === 'processing') {
      return {
        success: false,
        reason: 'Email already being processed by another worker',
      };
    }

    // Atomic claim: scheduled or rate_limited -> processing
    const result = await prisma.email.updateMany({
      where: {
        id: emailId,
        status: {
          in: ['scheduled', 'rate_limited'], // Safe states to claim from
        },
      },
      data: {
        status: 'processing',
        attempts: {
          increment: 1,
        },
      },
    });

    if (result.count === 0) {
      return {
        success: false,
        reason: 'Email status changed during claim attempt',
      };
    }

    // Fetch updated email data
    const updatedEmail = await prisma.email.findUnique({
      where: { id: emailId },
    });

    return {
      success: true,
      email: updatedEmail!,
    };
  }

  /**
   * Reset email to scheduled for safe retry
   * Only safe when SMTP has definitely NOT accepted the email
   * 
   * SAFE USAGE:
   * - Pre-send validation failures (bad recipient format)
   * - Connection refused before SMTP handshake
   * - Rate limit hit (reschedule with rate_limited status)
   * 
   * UNSAFE USAGE:
   * - After SMTP 2xx response (message accepted)
   * - After network timeout during send (ambiguous)
   * - After worker crash (processing status)
   */
  async resetToScheduled(emailId: string, newScheduledAt?: Date): Promise<void> {
    const data: Record<string, unknown> = {
      status: 'scheduled',
      error: null,
    };

    if (newScheduledAt) {
      data.scheduledAt = newScheduledAt;
    }

    await prisma.email.update({
      where: { id: emailId },
      data,
    });
  }

  /**
   * Mark email as rate-limited and reschedule
   * This is a safe transition that preserves the email for retry
   */
  async markRateLimited(emailId: string, newScheduledAt: Date, reason: string): Promise<void> {
    await prisma.email.update({
      where: { id: emailId },
      data: {
        status: 'rate_limited',
        scheduledAt: newScheduledAt,
        error: reason,
      },
    });
  }

  /**
   * Mark email as successfully sent
   * ONLY call this after SMTP server has accepted the message
   */
  async markSent(emailId: string, sentAt: Date, messageId?: string): Promise<void> {
    await prisma.email.update({
      where: { id: emailId },
      data: {
        status: 'sent',
        sentAt,
        error: messageId ? `Message-ID: ${messageId}` : null,
      },
    });

    // Update Elasticsearch (non-blocking)
    try {
      const { updateEmailStatus } = await import('./elasticsearch.js');
      await updateEmailStatus(emailId, 'sent', sentAt);
    } catch (error) {
      console.error('Failed to update Elasticsearch:', error);
    }
  }

  /**
   * Mark email as permanently failed
   * Use for:
   * - Invalid recipient address (5xx permanent SMTP error)
   * - Exceeded retry attempts
   * - Known non-retryable errors
   * 
   * DO NOT use for:
   * - Network timeouts (ambiguous - may have been sent)
   * - Temporary SMTP errors (4xx - should retry)
   */
  async markFailed(emailId: string, error: string): Promise<void> {
    await prisma.email.update({
      where: { id: emailId },
      data: {
        status: 'failed',
        error,
      },
    });

    // Update Elasticsearch (non-blocking)
    try {
      const { updateEmailStatus } = await import('./elasticsearch.js');
      await updateEmailStatus(emailId, 'failed');
    } catch (esError) {
      console.error('Failed to update Elasticsearch:', esError);
    }
  }

  /**
   * Update email status and metadata after send attempt
   * @deprecated Use specific status methods instead
   */
  async updateEmailStatus(emailId: string, update: UpdateEmailStatus): Promise<void> {
    const data: Record<string, unknown> = {
      status: update.status,
    };

    if (update.sentAt) {
      data.sentAt = update.sentAt;
    }

    if (update.error !== undefined) {
      data.error = update.error;
    }

    if (update.attempts !== undefined) {
      data.attempts = update.attempts;
    }

    await prisma.email.update({
      where: { id: emailId },
      data,
    });
  }

  /**
   * Get email by ID
   */
  async getEmailById(emailId: string): Promise<EmailRecord | null> {
    return await prisma.email.findUnique({
      where: { id: emailId },
    });
  }

  /**
   * Find emails that are stuck in 'processing' status
   * This can happen if the worker crashes after claiming but before updating status
   * 
   * CRITICAL: DO NOT automatically reset these to 'scheduled'!
   * 
   * If status = 'processing', one of three scenarios occurred:
   * 1. Worker is currently sending (wait)
   * 2. Worker crashed BEFORE SMTP accept (safe to retry, but we can't know)
   * 3. Worker crashed AFTER SMTP accept (message sent, DO NOT resend)
   * 
   * Exactly-once SMTP delivery is IMPOSSIBLE without distributed transactions.
   * Manual investigation required for each stuck email.
   */
  async findStuckProcessingEmails(olderThanMinutes: number = 5): Promise<EmailRecord[]> {
    const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);

    return await prisma.email.findMany({
      where: {
        status: 'processing',
        scheduledAt: {
          lte: cutoff,
        },
      },
    });
  }

  /**
   * Find scheduled emails that should have jobs but might be missing them
   * Used for reconciliation on startup
   * 
   * SAFE STATUSES FOR RECONCILIATION:
   * - scheduled: Never processed
   * - rate_limited: Waiting for retry window
   * 
   * UNSAFE STATUSES (excluded):
   * - processing: May be in-flight or stuck (needs investigation)
   * - sent: Already delivered
   * - failed: Permanent failure
   */
  async findScheduledEmails(limit: number = 1000): Promise<EmailRecord[]> {
    return await prisma.email.findMany({
      where: {
        status: {
          in: ['scheduled', 'rate_limited'],
        },
      },
      orderBy: {
        scheduledAt: 'asc',
      },
      take: limit,
    });
  }

  /**
   * Get emails by batch ID
   */
  async getEmailsByBatch(batchId: string): Promise<EmailRecord[]> {
    return await prisma.email.findMany({
      where: { batchId },
      orderBy: { scheduledAt: 'asc' },
    });
  }

  /**
   * Get email counts by status
   */
  async getEmailCounts(userId?: string) {
    const where = userId ? { userId } : {};

    const [scheduled, processing, rateLimited, sent, failed] = await Promise.all([
      prisma.email.count({ where: { ...where, status: 'scheduled' } }),
      prisma.email.count({ where: { ...where, status: 'processing' } }),
      prisma.email.count({ where: { ...where, status: 'rate_limited' } }),
      prisma.email.count({ where: { ...where, status: 'sent' } }),
      prisma.email.count({ where: { ...where, status: 'failed' } }),
    ]);

    return { scheduled, processing, rateLimited, sent, failed };
  }
}

export const emailService = new EmailService();
