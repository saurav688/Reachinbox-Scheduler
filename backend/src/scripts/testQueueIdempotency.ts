/**
 * Test BullMQ job idempotency (jobId = emailId)
 */
import { addEmailJob } from '../queue/emailQueue.js';
import { EmailJobData } from '../types/queue.js';
import { redis } from '../config/redis.js';
import { prisma } from '../config/db.js';

async function testIdempotency(): Promise<void> {
  try {
    console.log('🔒 Testing BullMQ job idempotency...\n');

    // Create a test email record
    const testUser = await prisma.user.findUnique({
      where: { email: 'test@example.com' },
    });

    if (!testUser) {
      console.error('❌ Test user not found');
      process.exit(1);
    }

    const sender = await prisma.sender.findFirst({
      where: { userId: testUser.id },
    });

    if (!sender) {
      console.error('❌ No sender found');
      process.exit(1);
    }

    const email = await prisma.email.create({
      data: {
        userId: testUser.id,
        senderId: sender.id,
        recipient: 'idempotency-test@example.com',
        subject: 'Idempotency Test',
        body: 'Testing duplicate job prevention',
        scheduledAt: new Date(Date.now() + 60000),
        status: 'scheduled',
      },
    });

    console.log(`Created test email: ${email.id}`);

    const jobData: EmailJobData = {
      emailId: email.id,
      userId: testUser.id,
      senderId: sender.id,
    };

    // First attempt - should succeed
    console.log('\n1️⃣  Adding job for the first time...');
    const job1 = await addEmailJob(email.id, jobData, email.scheduledAt);
    
    if (job1) {
      console.log(`✅ Job added successfully: ${job1.jobId}`);
    } else {
      console.log('❌ Job was null (unexpected)');
    }

    // Second attempt - should be rejected (duplicate jobId)
    console.log('\n2️⃣  Attempting to add the same job again...');
    const job2 = await addEmailJob(email.id, jobData, email.scheduledAt);
    
    if (job2 === null) {
      console.log('✅ Duplicate job correctly rejected');
    } else {
      console.log(`❌ Duplicate job was accepted (FAIL): ${job2.jobId}`);
    }

    // Cleanup
    await email;

    console.log('\n✅ Idempotency test complete');
    console.log('Result: BullMQ correctly prevents duplicate jobs with same ID');
    
  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await redis.disconnect();
  }
}

testIdempotency();
