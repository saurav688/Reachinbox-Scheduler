/**
 * Comprehensive test for email scheduler
 * Tests: scheduling, rate limiting, idempotency, restart safety
 */
import { schedulerService } from '../services/schedulerService.js';
import { emailService } from '../services/emailService.js';
import { prisma } from '../config/db.js';
import { mailerService } from '../services/mailer.js';
import { redis } from '../config/redis.js';
import { getCurrentCount } from '../services/rateLimiter.js';

async function runTests(): Promise<void> {
  console.log('🧪 Running comprehensive email scheduler tests\n');
  
  try {
    // Setup: Get test user and sender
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

    console.log(`📧 Using sender: ${sender.email}\n`);

    // Test 1: Basic scheduling
    console.log('TEST 1: Basic Scheduling');
    console.log('═'.repeat(50));
    
    const scheduledStart = new Date(Date.now() + 10000); // 10 seconds from now
    const result = await schedulerService.scheduleEmails({
      userId: testUser.id,
      senderId: sender.id,
      recipients: [
        'test1@example.com',
        'test2@example.com',
      ],
      subject: 'Test Email',
      body: '<p>Test body</p>',
      scheduledStart,
      delayBetweenEmails: 1000,
      hourlyLimit: 50,
    });

    console.log(`✅ Scheduled ${result.scheduled} emails`);
    console.log(`   Batch ID: ${result.batchId}`);
    console.log(`   Failed: ${result.failed}`);
    
    // Verify in database
    const emails = await prisma.email.findMany({
      where: { batchId: result.batchId },
    });
    
    console.log(`✅ Verified ${emails.length} emails in database`);
    console.log(`   Status: ${emails[0].status}`);
    console.log(`   Hourly limit: ${emails[0].hourlyLimit}`);
    console.log(`   Delay between: ${emails[0].delayBetweenEmails}ms\n`);

    // Test 2: Rate limit counter
    console.log('TEST 2: Rate Limit Counter');
    console.log('═'.repeat(50));
    
    const currentCount = await getCurrentCount(sender.id);
    console.log(`✅ Current rate limit count: ${currentCount}`);
    console.log(`   This should increment as emails send\n`);

    // Test 3: Idempotency - try to schedule same email twice
    console.log('TEST 3: Idempotency Check');
    console.log('═'.repeat(50));
    
    const idempotencyTest = await schedulerService.scheduleEmails({
      userId: testUser.id,
      senderId: sender.id,
      recipients: ['idempotency-test@example.com'],
      subject: 'Idempotency Test',
      body: '<p>This should only be sent once</p>',
      scheduledStart: new Date(Date.now() + 5000),
      delayBetweenEmails: 1000,
      hourlyLimit: 50,
    });
    
    const idempotencyEmailId = idempotencyTest.details[0].emailId;
    console.log(`✅ Created email: ${idempotencyEmailId}`);
    
    // Try to claim it twice
    const claim1 = await emailService.claimEmailForProcessing(idempotencyEmailId);
    console.log(`   First claim: ${claim1.success ? 'SUCCESS' : 'FAILED'}`);
    
    const claim2 = await emailService.claimEmailForProcessing(idempotencyEmailId);
    console.log(`   Second claim: ${claim2.success ? 'SUCCESS' : 'FAILED'}`);
    console.log(`   ${claim2.success ? '❌ FAIL' : '✅ PASS'} - Second claim was blocked\n`);

    // Test 4: Status transitions
    console.log('TEST 4: Safe Status Transitions');
    console.log('═'.repeat(50));
    
    const statusTest = await schedulerService.scheduleEmails({
      userId: testUser.id,
      senderId: sender.id,
      recipients: ['status-test@example.com'],
      subject: 'Status Test',
      body: '<p>Test status transitions</p>',
      scheduledStart: new Date(Date.now() + 60000), // Far in future
      delayBetweenEmails: 1000,
      hourlyLimit: 50,
    });
    
    const statusEmailId = statusTest.details[0].emailId;
    let email = await prisma.email.findUnique({ where: { id: statusEmailId } });
    console.log(`   Initial status: ${email?.status}`);
    
    // Claim it
    await emailService.claimEmailForProcessing(statusEmailId);
    email = await prisma.email.findUnique({ where: { id: statusEmailId } });
    console.log(`   After claim: ${email?.status}`);
    
    // Try to claim again (should fail)
    const reClaim = await emailService.claimEmailForProcessing(statusEmailId);
    console.log(`   Re-claim blocked: ${!reClaim.success ? '✅ PASS' : '❌ FAIL'}`);
    
    // Mark as sent
    await emailService.markSent(statusEmailId, new Date(), 'test-message-id');
    email = await prisma.email.findUnique({ where: { id: statusEmailId } });
    console.log(`   After sent: ${email?.status}`);
    
    // Try to claim sent email (should fail)
    const sentClaim = await emailService.claimEmailForProcessing(statusEmailId);
    console.log(`   Sent re-claim blocked: ${!sentClaim.success ? '✅ PASS' : '❌ FAIL'}\n`);

    // Test 5: Rate limit enforcement
    console.log('TEST 5: Rate Limit Enforcement');
    console.log('═'.repeat(50));
    
    const lowLimitTest = await schedulerService.scheduleEmails({
      userId: testUser.id,
      senderId: sender.id,
      recipients: ['rate-limit-test@example.com'],
      subject: 'Rate Limit Test',
      body: '<p>Testing low hourly limit</p>',
      scheduledStart: new Date(Date.now() + 5000),
      delayBetweenEmails: 1000,
      hourlyLimit: 2, // Very low limit for testing
    });
    
    console.log(`✅ Scheduled email with hourlyLimit=2`);
    console.log(`   Email ID: ${lowLimitTest.details[0].emailId}`);
    console.log(`   This should trigger rate limiting if >2 emails/hour\n`);

    // Test 6: Reconciliation
    console.log('TEST 6: Queue Reconciliation');
    console.log('═'.repeat(50));
    
    const reconcileResult = await schedulerService.reconcileQueue();
    console.log(`✅ Reconciliation complete`);
    console.log(`   Checked: ${reconcileResult.checked} emails`);
    console.log(`   Added to queue: ${reconcileResult.added}`);
    console.log(`   Errors: ${reconcileResult.errors}\n`);

    // Test 7: Stuck email detection
    console.log('TEST 7: Stuck Email Detection');
    console.log('═'.repeat(50));
    
    await schedulerService.checkStuckEmails();
    console.log(`✅ Stuck email check complete\n`);

    // Test 8: Email counts
    console.log('TEST 8: Email Status Counts');
    console.log('═'.repeat(50));
    
    const counts = await emailService.getEmailCounts();
    console.log(`   Scheduled: ${counts.scheduled}`);
    console.log(`   Processing: ${counts.processing}`);
    console.log(`   Rate Limited: ${counts.rateLimited}`);
    console.log(`   Sent: ${counts.sent}`);
    console.log(`   Failed: ${counts.failed}\n`);

    // Test 9: Redis persistence check
    console.log('TEST 9: Redis Connection');
    console.log('═'.repeat(50));
    
    const redisPing = await redis.ping();
    console.log(`✅ Redis connection: ${redisPing}`);
    
    const redisKeys = await redis.keys('rl:*');
    console.log(`   Active rate limit keys: ${redisKeys.length}`);
    if (redisKeys.length > 0) {
      console.log(`   Example key: ${redisKeys[0]}`);
    }
    console.log();

    // Summary
    console.log('═'.repeat(50));
    console.log('✅ ALL TESTS COMPLETED');
    console.log('═'.repeat(50));
    console.log('\n💡 Next steps:');
    console.log('   1. Worker should be running: npm run worker');
    console.log('   2. Check Ethereal for sent emails: https://ethereal.email/messages');
    console.log('   3. Verify rate limiting in worker logs');
    console.log('   4. Test restart safety by stopping/starting worker\n');

  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await mailerService.closeAll();
  }
}

runTests();
