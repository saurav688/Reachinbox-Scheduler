/**
 * Test rate limiting specifically
 */
import { schedulerService } from '../services/schedulerService.js';
import { prisma } from '../config/db.js';
import { mailerService } from '../services/mailer.js';

async function testRateLimit(): Promise<void> {
  try {
    console.log('⏱️  Testing Rate Limiting\n');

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
      console.error('❌ No senders found');
      process.exit(1);
    }

    console.log(`Using sender: ${sender.email}`);
    console.log(`Setting hourlyLimit to 3 emails per hour\n`);

    // Schedule 5 emails with low hourly limit (should trigger rate limiting)
    const result = await schedulerService.scheduleEmails({
      userId: testUser.id,
      senderId: sender.id,
      recipients: [
        'ratelimit1@example.com',
        'ratelimit2@example.com',
        'ratelimit3@example.com',
        'ratelimit4@example.com', // This should be rate limited
        'ratelimit5@example.com', // This should be rate limited
      ],
      subject: 'Rate Limit Test',
      body: '<p>Testing rate limiting with hourlyLimit=3</p>',
      scheduledStart: new Date(Date.now() + 5000), // 5 seconds from now
      delayBetweenEmails: 1000,
      hourlyLimit: 3, // Only 3 emails per hour allowed
    });

    console.log(`✅ Scheduled ${result.scheduled} emails`);
    console.log(`   Batch ID: ${result.batchId}\n`);

    console.log('📋 Expected behavior:');
    console.log('   - First 3 emails: Send immediately');
    console.log('   - Emails 4-5: Rate limited, rescheduled to next hour');
    console.log('   - Check worker logs for "Rate limit hit" messages\n');

    console.log('💡 Monitor with:');
    console.log('   - Worker logs (should show rate limit messages)');
    console.log('   - Database: SELECT status, scheduled_at FROM emails WHERE batch_id = ?');
    console.log('   - Redis: Check counter with getCurrentCount()\n');

  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await mailerService.closeAll();
  }
}

testRateLimit();
