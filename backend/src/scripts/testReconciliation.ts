/**
 * Test database-to-queue reconciliation
 */
import { schedulerService } from '../services/schedulerService.js';
import { prisma } from '../config/db.js';
import { redis } from '../config/redis.js';

async function testReconciliation(): Promise<void> {
  try {
    console.log('🔄 Testing queue reconciliation...\n');

    // Run reconciliation
    const result = await schedulerService.reconcileQueue();

    console.log(`📊 Reconciliation Results:`);
    console.log(`   Checked: ${result.checked} scheduled emails`);
    console.log(`   Added: ${result.added} missing jobs`);
    console.log(`   Errors: ${result.errors}`);

    if (result.added > 0) {
      console.log('\n✅ Reconciliation successfully added missing jobs');
    } else if (result.checked === 0) {
      console.log('\n✅ No scheduled emails in database');
    } else {
      console.log('\n✅ All scheduled emails have corresponding queue jobs');
    }

  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await redis.disconnect();
  }
}

testReconciliation();
