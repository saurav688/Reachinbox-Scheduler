import { Worker } from 'bullmq';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { redis, disconnectRedis } from './config/redis.js';
import { env } from './config/env.js';
import { schedulerService } from './services/schedulerService.js';
import { processEmailJob } from './worker/emailWorker.js';
import { EmailJobData } from './types/queue.js';

// Worker entry point - Phase 2 implementation

let worker: Worker | null = null;

async function startWorker(): Promise<void> {
  try {
    console.log('🔧 Starting email worker...');
    
    await connectDatabase();
    await redis.ping(); // Verify Redis connection
    
    console.log(`📊 Worker concurrency: ${env.WORKER_CONCURRENCY}`);
    console.log(`⏱️  Min delay between emails: ${env.MIN_DELAY_BETWEEN_EMAILS_MS}ms`);
    console.log(`📨 Max emails per hour per sender: ${env.MAX_EMAILS_PER_HOUR_PER_SENDER}`);
    
    // Run reconciliation on startup
    console.log('\n🔄 Running startup reconciliation...');
    await schedulerService.reconcileQueue();
    
    // Check for stuck emails
    await schedulerService.checkStuckEmails();
    
    // Initialize BullMQ worker
    worker = new Worker<EmailJobData>(
      'emails',
      processEmailJob,
      {
        connection: redis,
        concurrency: parseInt(env.WORKER_CONCURRENCY, 10),
        limiter: {
          max: 1,
          duration: parseInt(env.MIN_DELAY_BETWEEN_EMAILS_MS, 10),
        },
      },
    );

    worker.on('completed', (job) => {
      console.log(`✅ Job ${job.id} completed`);
    });

    worker.on('failed', (job, error) => {
      console.error(`❌ Job ${job?.id} failed:`, error.message);
    });

    worker.on('error', (error) => {
      console.error('Worker error:', error);
    });
    
    // Periodic reconciliation to handle rate-limited emails
    // Check every minute for emails that need to be re-queued
    setInterval(async () => {
      try {
        const result = await schedulerService.reconcileQueue();
        if (result.added > 0) {
          console.log(`🔄 Reconciliation: added ${result.added} rate-limited emails back to queue`);
        }
      } catch (error) {
        console.error('Reconciliation error:', error);
      }
    }, 60000); // Every 60 seconds
    
    console.log('\n✅ Worker ready and processing jobs');
  } catch (error) {
    console.error('Failed to start worker:', error);
    process.exit(1);
  }
}

async function gracefulShutdown(signal: string): Promise<void> {
  console.log(`\n${signal} received, shutting down worker...`);
  
  if (worker) {
    await worker.close();
    console.log('Worker closed');
  }
  
  await disconnectDatabase();
  await disconnectRedis();
  
  console.log('Worker shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

startWorker();
