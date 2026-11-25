/**
 * Email Worker - Core email sending logic with rate limiting and retry handling
 * 
 * Key architectural decisions:
 * 
 * 1. ATOMIC CLAIM: Database status update ensures only one worker processes each email,
 *    preventing duplicate sends even if BullMQ retries the job.
 * 
 * 2. RATE LIMITING: Redis Lua scripts provide atomic check-and-increment across distributed
 *    workers. UTC hourly windows prevent timezone issues. Per-batch limits allow different
 *    schedules to coexist.
 * 
 * 3. ERROR CLASSIFICATION: 
 *    - Pre-SMTP errors (connection refused, DNS): Safe to retry, can release rate limit slot
 *    - Post-SMTP errors (after 2xx): May have been sent, do NOT release slot, mark ambiguous
 *    - Permanent errors (5xx recipient rejection): Do NOT retry
 * 
 * 4. EXACTLY-ONCE LIMITATION: True exactly-once SMTP delivery is IMPOSSIBLE without distributed
 *    transactions. If worker crashes after SMTP accepts but before DB update, email is stuck
 *    in 'processing'. This requires manual investigation - we cannot safely determine if the
 *    email was delivered.
 * 
 * 5. RESCHEDULING: Rate-limited jobs use moveToDelayed() with token to reschedule to next hour.
 *    Database status set to 'rate_limited' allows safe reconciliation after restart.
 * 
 * 6. IDEMPOTENCY: jobId = emailId in queue, atomic claim in DB, and status checks prevent
 *    duplicate sends across restarts, retries, and concurrent workers.
 */

import { Job, DelayedError } from 'bullmq';
import { EmailJobData } from '../types/queue.js';
import { emailService } from '../services/emailService.js';
import { mailerService } from '../services/mailer.js';
import { checkAndIncrementRateLimit, releaseRateLimitSlot } from '../services/rateLimiter.js';
import { slackService } from '../services/slackService.js';
import { prisma } from '../config/db.js';

/**
 * Process a single email job
 * 
 * @param job - BullMQ job containing email metadata
 * @param token - Lock token for moveToDelayed operation
 */
export async function processEmailJob(
  job: Job<EmailJobData>,
  token?: string,
): Promise<void> {
  const { emailId, senderId } = job.data;
  
  // Step 1: Atomic claim with safety checks
  // This prevents duplicate sends even if the job is retried
  const claimResult = await emailService.claimEmailForProcessing(emailId);
  
  if (!claimResult.success) {
    // Email already processed, in invalid state, or claimed by another worker
    console.log(`⏭️  Skip ${emailId}: ${claimResult.reason}`);
    return; // Job completes successfully (idempotency)
  }
  
  const email = claimResult.email!;
  
  // Fetch sender email for Slack notification
  const sender = await prisma.sender.findUnique({
    where: { id: email.senderId },
    select: { email: true },
  });
  const senderEmail = sender?.email || 'unknown';
  
  console.log(`📧 Processing ${emailId} to ${email.recipient} (sender: ${senderId})`);
  
  // Step 2: Atomic rate limit check and increment
  // Uses Redis Lua script to prevent race conditions across workers
  let rateLimitResult;
  try {
    rateLimitResult = await checkAndIncrementRateLimit(
      email.senderId,
      email.hourlyLimit, // Use per-batch limit, not global env
    );
  } catch (error) {
    // Redis failure - treat as temporary error, let BullMQ retry
    const msg = error instanceof Error ? error.message : 'Redis error';
    console.error(`❌ Rate limit check failed for ${emailId}: ${msg}`);
    // Reset to scheduled for retry
    await emailService.resetToScheduled(emailId);
    throw new Error(`Rate limit check failed: ${msg}`);
  }
  
  if (!rateLimitResult.allowed) {
    // Rate limit exceeded - reschedule to next hour window using BullMQ
    console.warn(
      `⏱️  Rate limit hit for sender ${email.senderId}: ` +
      `${rateLimitResult.count}/${rateLimitResult.limit}`,
    );
    
    const nextWindowStart = rateLimitResult.nextWindowStart!;
    const nextTimestamp = nextWindowStart.getTime();
    
    // Update database status to rate_limited with new schedule time
    await emailService.markRateLimited(
      emailId,
      nextWindowStart,
      `Rate limit: ${rateLimitResult.count}/${rateLimitResult.limit}`,
    );
    
    // Send Slack notification (non-blocking, failures are logged but don't break email sending)
    const hourWindow = new Date().toISOString().substring(0, 13).replace(/[-:T]/g, ''); // YYYYMMDDHH
    slackService.sendRateLimitNotification({
      userId: email.userId,
      senderEmail: senderEmail,
      hourlyLimit: email.hourlyLimit,
      currentCount: rateLimitResult.count,
      window: hourWindow,
      nextWindow: nextWindowStart,
    }).catch(err => {
      console.error('Slack notification error (non-fatal):', err);
    });
    
    // Reschedule using BullMQ delayed jobs
    if (token) {
      await job.moveToDelayed(nextTimestamp, token);
      console.log(`🔄 Rescheduled ${emailId} to ${nextWindowStart.toISOString()} (BullMQ delayed)`);
    } else {
      console.warn(`⚠️  No token for ${emailId}, falling back to reconciliation`);
    }
    
    // Throw DelayedError to signal BullMQ this is a delayed job, not a failure
    throw new DelayedError();
  }
  
  console.log(
    `✓ Rate limit OK for sender ${email.senderId}: ` +
    `${rateLimitResult.count}/${rateLimitResult.limit}`,
  );
  
  // Step 3: Send email via SMTP
  let smtpResult;
  try {
    smtpResult = await mailerService.sendEmail(email.senderId, {
      to: email.recipient,
      subject: email.subject,
      html: email.body,
      text: email.body, // Plain text fallback
    });
  } catch (error) {
    // Exception during SMTP attempt (network error, connection failure)
    const errorMessage = error instanceof Error ? error.message : 'Unknown SMTP error';
    
    // Classify error to determine if we can safely retry
    const isPreSendError = 
      errorMessage.toLowerCase().includes('econnrefused') ||
      errorMessage.toLowerCase().includes('connection refused') ||
      errorMessage.toLowerCase().includes('getaddrinfo') ||
      errorMessage.toLowerCase().includes('dns') ||
      errorMessage.toLowerCase().includes('timeout') === false; // Not a timeout
    
    if (isPreSendError) {
      // Connection failed BEFORE SMTP handshake
      // Safe to release rate limit slot and retry
      console.error(`❌ Pre-send error for ${emailId}: ${errorMessage}`);
      
      try {
        await releaseRateLimitSlot(email.senderId, rateLimitResult.currentWindow);
        console.log(`↩️  Released rate limit slot for ${email.senderId}`);
      } catch (releaseError) {
        console.error(`⚠️  Failed to release slot: ${releaseError}`);
        // Continue - better to have incorrect counter than lose the email
      }
      
      // Reset to scheduled for retry
      await emailService.resetToScheduled(emailId);
      
      // Throw error to trigger BullMQ retry with exponential backoff
      throw new Error(`Pre-send error: ${errorMessage}`);
    } else {
      // Ambiguous error (timeout, unknown) - cannot determine if SMTP accepted
      // DO NOT release rate limit slot - email may have been sent
      // DO NOT retry - mark as failed to prevent potential duplicate
      console.error(`❌ Ambiguous error for ${emailId}: ${errorMessage}`);
      await emailService.markFailed(
        emailId,
        `Ambiguous delivery outcome: ${errorMessage}. Manual verification required.`,
      );
      return; // Do not retry
    }
  }
  
  // Step 4: Handle SMTP result
  if (smtpResult.success) {
    // Email successfully delivered to SMTP server
    await emailService.markSent(emailId, new Date(), smtpResult.messageId);
    
    console.log(`✅ Sent ${emailId} to ${email.recipient}`);
    if (smtpResult.previewUrl) {
      console.log(`   Preview: ${smtpResult.previewUrl}`);
    }
    if (smtpResult.messageId) {
      console.log(`   Message-ID: ${smtpResult.messageId}`);
    }
  } else {
    // SMTP returned error (non-exception path)
    const errorMessage = smtpResult.error || 'Unknown SMTP error';
    
    // Check if this is a permanent failure (5xx SMTP codes)
    const isPermanentFailure =
      errorMessage.includes('550') || // Recipient rejected
      errorMessage.includes('551') ||
      errorMessage.includes('552') ||
      errorMessage.includes('553') ||
      errorMessage.includes('554') ||
      errorMessage.toLowerCase().includes('recipient rejected') ||
      errorMessage.toLowerCase().includes('mailbox unavailable') ||
      errorMessage.toLowerCase().includes('user unknown');
    
    if (isPermanentFailure) {
      // Permanent failure - do not retry
      // Do NOT release rate limit slot (SMTP may have attempted delivery)
      console.error(`❌ Permanent failure for ${emailId}: ${errorMessage}`);
      await emailService.markFailed(emailId, `Permanent failure: ${errorMessage}`);
      return; // Do not retry
    } else {
      // Temporary failure (4xx SMTP codes) - should retry
      console.warn(`⚠️  Temporary failure for ${emailId}: ${errorMessage}`);
      
      // Check if this is truly pre-send (connection-level)
      const isConnectionError =
        errorMessage.toLowerCase().includes('connection') ||
        errorMessage.toLowerCase().includes('refused');
      
      if (isConnectionError) {
        // Safe to release slot and retry
        try {
          await releaseRateLimitSlot(email.senderId, rateLimitResult.currentWindow);
        } catch (releaseError) {
          console.error(`⚠️  Failed to release slot: ${releaseError}`);
        }
      }
      
      // Reset to scheduled for BullMQ retry
      await emailService.resetToScheduled(emailId);
      
      // Throw to trigger retry
      throw new Error(`Temporary SMTP error: ${errorMessage}`);
    }
  }
}
