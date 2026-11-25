/**
 * Email job data stored in BullMQ
 * Only stores the email ID - all other data is in the database
 */
export interface EmailJobData {
  emailId: string; // Primary identifier
  userId: string; // For logging and debugging
  senderId: string; // For rate limiting lookup
}

/**
 * Email status in database
 * - scheduled: Ready to send
 * - rate_limited: Waiting for rate limit window
 * - processing: Currently being sent
 * - sent: Successfully delivered to SMTP
 * - failed: Permanent failure (no retry)
 */
export type EmailStatus = 'scheduled' | 'rate_limited' | 'processing' | 'sent' | 'failed';

/**
 * Result of sending an email
 */
export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  previewUrl?: string;
  error?: string;
}
