import { Queue, QueueOptions, DefaultJobOptions } from 'bullmq';
import { redis } from '../config/redis.js';
import { EmailJobData } from '../types/queue.js';

const queueName = 'emails';

/**
 * Default job options for email queue
 * - Bounded retries for safe retryable failures
 * - Exponential backoff
 * - Keep history for monitoring
 */
const defaultJobOptions: DefaultJobOptions = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000, // Start with 2 seconds
  },
  removeOnComplete: {
    count: 1000, // Keep last 1000 completed jobs
    age: 24 * 3600, // Keep for 24 hours
  },
  removeOnFail: {
    count: 5000, // Keep more failed jobs for debugging
    age: 7 * 24 * 3600, // Keep for 7 days
  },
};

/**
 * Queue options for BullMQ
 */
const queueOptions: QueueOptions = {
  connection: redis,
  defaultJobOptions,
};

/**
 * Email queue instance
 * Uses Redis for persistence with AOF enabled
 */
export const emailQueue = new Queue<EmailJobData>(queueName, queueOptions);

/**
 * Add an email job to the queue
 * @param emailId - Database email ID (used as job ID for idempotency)
 * @param data - Job data containing email metadata
 * @param scheduledAt - When the email should be sent
 * @returns Job instance or null if job already exists
 */
export async function addEmailJob(
  emailId: string,
  data: EmailJobData,
  scheduledAt: Date,
): Promise<{ jobId: string; delay: number } | null> {
  const now = Date.now();
  const delay = Math.max(0, scheduledAt.getTime() - now);

  try {
    // jobId = emailId ensures idempotency
    // If a job with this ID already exists, BullMQ will reject it
    const job = await emailQueue.add(
      'send-email',
      data,
      {
        jobId: emailId, // Critical: prevents duplicate jobs
        delay,
      },
    );

    return {
      jobId: job.id!,
      delay,
    };
  } catch (error) {
    // If job already exists, BullMQ throws an error
    if (error instanceof Error && error.message.includes('already exists')) {
      console.warn(`Job ${emailId} already exists in queue, skipping`);
      return null;
    }
    throw error;
  }
}

/**
 * Check if a job exists in the queue
 */
export async function jobExists(emailId: string): Promise<boolean> {
  const job = await emailQueue.getJob(emailId);
  return job !== undefined;
}

/**
 * Get job status
 */
export async function getJobStatus(emailId: string): Promise<string | null> {
  const job = await emailQueue.getJob(emailId);
  if (!job) {
    return null;
  }

  const state = await job.getState();
  return state;
}

/**
 * Remove a job from the queue
 * Used for cleanup or cancellation
 */
export async function removeEmailJob(emailId: string): Promise<boolean> {
  const job = await emailQueue.getJob(emailId);
  if (!job) {
    return false;
  }

  await job.remove();
  return true;
}

/**
 * Get queue metrics
 */
export async function getQueueMetrics() {
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    emailQueue.getWaitingCount(),
    emailQueue.getActiveCount(),
    emailQueue.getCompletedCount(),
    emailQueue.getFailedCount(),
    emailQueue.getDelayedCount(),
  ]);

  return {
    waiting,
    active,
    completed,
    failed,
    delayed,
    total: waiting + active + completed + failed + delayed,
  };
}

/**
 * Close the queue connection gracefully
 */
export async function closeQueue(): Promise<void> {
  await emailQueue.close();
  console.log('Email queue closed');
}
