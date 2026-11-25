/**
 * Development-only test script for scheduling emails
 * Uses the seeded test user to avoid exposing unprotected API
 */
import { schedulerService } from '../services/schedulerService.js';
import { prisma } from '../config/db.js';
import { mailerService } from '../services/mailer.js';

async function testScheduling(): Promise<void> {
  try {
    console.log('📧 Testing email scheduling...\n');

    // Get test user
    const testUser = await prisma.user.findUnique({
      where: { email: 'test@example.com' },
    });

    if (!testUser) {
      console.error('❌ Test user not found - run seed script first');
      process.exit(1);
    }

    // Get a sender
    const sender = await prisma.sender.findFirst({
      where: { userId: testUser.id },
    });

    if (!sender) {
      console.error('❌ No senders found - run seed script first');
      process.exit(1);
    }

    console.log(`Using sender: ${sender.email}`);

    // Schedule emails for 30 seconds from now
    const scheduledStart = new Date(Date.now() + 30000);
    console.log(`Scheduled start: ${scheduledStart.toISOString()}\n`);

    const result = await schedulerService.scheduleEmails({
      userId: testUser.id,
      senderId: sender.id,
      recipients: [
        'recipient1@example.com',
        'recipient2@example.com',
        'recipient3@example.com',
      ],
      subject: 'Test Email from ReachInbox Scheduler',
      body: '<h1>Hello!</h1><p>This is a test email from the scheduling system.</p>',
      scheduledStart,
      delayBetweenEmails: 2000, // 2 seconds between each
      hourlyLimit: 50,
    });

    console.log('📊 Scheduling Result:');
    console.log(`Batch ID: ${result.batchId}`);
    console.log(`Scheduled: ${result.scheduled}`);
    console.log(`Failed: ${result.failed}`);
    console.log('\n📋 Details:');
    
    result.details.forEach((detail, index) => {
      console.log(`\n${index + 1}. ${detail.recipient}`);
      console.log(`   Email ID: ${detail.emailId}`);
      console.log(`   Scheduled At: ${detail.scheduledAt.toISOString()}`);
      console.log(`   Queued: ${detail.queued ? '✅' : '❌'}`);
      if (detail.error) {
        console.log(`   Error: ${detail.error}`);
      }
    });

    console.log('\n✅ Scheduling test complete');
    console.log('\n💡 To see these emails send:');
    console.log('   1. Start the worker: npm run worker');
    console.log('   2. Wait for scheduled time');
    console.log('   3. Check Ethereal: https://ethereal.email/messages');
    
  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await mailerService.closeAll();
  }
}

testScheduling();
