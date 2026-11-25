import { randomUUID } from 'crypto';
import { emailService } from './emailService.js';
import { addEmailJob, jobExists } from '../queue/emailQueue.js';
import { EmailJobData } from '../types/queue.js';
import { indexEmail } from './elasticsearch.js';

export interface ScheduleEmailRequest {
  userId: string;
  senderId: string;
  recipients: string[];
  subject: string;
  body: string;
  scheduledStart: Date;
  delayBetweenEmails: number; // milliseconds
  hourlyLimit: number; // emails per hour for this batch
}

export interface ScheduleEmailResponse {
  batchId: string;
  scheduled: number;
  failed: number;
  details: {
    emailId: string;
    recipient: string;
    scheduledAt: Date;
    queued: boolean;
    error?: string;
  }[];
}

export class SchedulerService {
  /**
   * Schedule a batch of emails
   * 
   * Process:
   * 1. Generate batch ID
   * 2. Create database records first (source of truth)
   * 3. Add jobs to BullMQ queue
   * 4. If queue insertion fails, email remains in DB for reconciliation
   */
  async scheduleEmails(request: ScheduleEmailRequest): Promise<ScheduleEmailResponse> {
    const batchId = randomUUID();
    const details: ScheduleEmailResponse['details'] = [];
    let scheduled = 0;
    let failed = 0;

    // Calculate scheduled time for each recipient with delay
    for (let i = 0; i < request.recipients.length; i++) {
      const recipient = request.recipients[i];
      const scheduledAt = new Date(
        request.scheduledStart.getTime() + i * request.delayBetweenEmails,
      );

      try {
        // Step 1: Create database record (source of truth)
        const emailRecord = await emailService.createEmail({
          userId: request.userId,
          senderId: request.senderId,
          recipient,
          subject: request.subject,
          body: request.body,
          scheduledAt,
          batchId,
          delayBetweenEmails: request.delayBetweenEmails,
          hourlyLimit: request.hourlyLimit,
        });

        // Index in Elasticsearch (non-blocking, failures don't stop scheduling)
        try {
          const { prisma } = await import('../config/db.js');
          const sender = await prisma.sender.findUnique({
            where: { id: request.senderId },
            select: { email: true },
          });

          if (sender) {
            await indexEmail({
              id: emailRecord.id,
              userId: request.userId,
              senderId: request.senderId,
              senderEmail: sender.email,
              recipient: emailRecord.recipient,
              subject: emailRecord.subject,
              body: emailRecord.body,
              status: emailRecord.status,
              scheduledAt: emailRecord.scheduledAt.toISOString(),
              sentAt: emailRecord.sentAt?.toISOString() || null,
              createdAt: emailRecord.createdAt.toISOString(),
            });
          }
        } catch (esError) {
          console.error('Elasticsearch indexing failed:', esError);
          // Continue - don't block scheduling
        }

        // Step 2: Add to BullMQ queue with emailId as jobId
        const jobData: EmailJobData = {
          emailId: emailRecord.id,
          userId: request.userId,
          senderId: request.senderId,
        };

        try {
          const job = await addEmailJob(emailRecord.id, jobData, scheduledAt);
          
          details.push({
            emailId: emailRecord.id,
            recipient,
            scheduledAt,
            queued: job !== null,
          });

          if (job) {
            scheduled++;
          } else {
            // Job already exists - this is OK (idempotency)
            scheduled++;
          }
        } catch (queueError) {
          // Queue insertion failed but DB record exists
          // This will be picked up by reconciliation
          console.error(`Queue insertion failed for ${emailRecord.id}:`, queueError);
          
          details.push({
            emailId: emailRecord.id,
            recipient,
            scheduledAt,
            queued: false,
            error: 'Queue insertion failed - will retry via reconciliation',
          });
          
          // Still count as scheduled since it's in the database
          scheduled++;
        }
      } catch (dbError) {
        // Database insertion failed - cannot proceed
        console.error(`Failed to create email record for ${recipient}:`, dbError);
        
        details.push({
          emailId: 'none',
          recipient,
          scheduledAt,
          queued: false,
          error: dbError instanceof Error ? dbError.message : 'Database error',
        });
        
        failed++;
      }
    }

    return {
      batchId,
      scheduled,
      failed,
      details,
    };
  }

  /**
   * Reconcile database and queue state
   * Find scheduled emails that are missing queue jobs and re-add them
   * 
   * Called on worker startup to handle:
   * - Queue insertion failures
   * - Emails scheduled while worker was down
   */
  async reconcileQueue(): Promise<{ checked: number; added: number; errors: number }> {
    console.log('🔄 Starting queue reconciliation...');

    const scheduledEmails = await emailService.findScheduledEmails();
    console.log(`Found ${scheduledEmails.length} scheduled emails in database`);

    let added = 0;
    let errors = 0;

    for (const email of scheduledEmails) {
      try {
        // Check if job exists in queue
        const exists = await jobExists(email.id);
        
        if (!exists) {
          // Job is missing - add it
          const jobData: EmailJobData = {
            emailId: email.id,
            userId: email.userId,
            senderId: email.senderId,
          };

          const job = await addEmailJob(email.id, jobData, email.scheduledAt);
          
          if (job) {
            console.log(`✅ Reconciled: ${email.id} (recipient: ${email.recipient})`);
            added++;
          }
        }
      } catch (error) {
        console.error(`❌ Failed to reconcile ${email.id}:`, error);
        errors++;
      }
    }

    console.log(`✅ Reconciliation complete: ${added} jobs added, ${errors} errors`);

    return {
      checked: scheduledEmails.length,
      added,
      errors,
    };
  }

  /**
   * Check for emails stuck in processing status
   * These require manual investigation as they may have been sent
   */
  async checkStuckEmails(): Promise<void> {
    const stuck = await emailService.findStuckProcessingEmails(5);
    
    if (stuck.length > 0) {
      console.warn(`⚠️  Found ${stuck.length} emails stuck in processing status`);
      console.warn('These require manual investigation - they may have been sent to SMTP');
      stuck.forEach(email => {
        console.warn(`  - ${email.id} (${email.recipient}) scheduled at ${email.scheduledAt}`);
      });
    }
  }
}

export const schedulerService = new SchedulerService();
