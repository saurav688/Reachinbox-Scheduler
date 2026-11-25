import { mailerService } from '../services/mailer.js';
import { prisma } from '../config/db.js';

async function testSMTP(): Promise<void> {
  try {
    console.log('🔍 Testing SMTP connectivity...\n');

    const senders = await prisma.sender.findMany({
      select: { id: true, email: true },
    });

    if (senders.length === 0) {
      console.error('❌ No senders found in database');
      process.exit(1);
    }

    console.log(`Found ${senders.length} sender(s)\n`);

    for (const sender of senders) {
      console.log(`Testing: ${sender.email}`);
      const result = await mailerService.verifySender(sender.id);
      
      if (result.success) {
        console.log(`✅ SMTP connection successful\n`);
      } else {
        console.log(`❌ SMTP connection failed: ${result.error}\n`);
      }
    }

    console.log('SMTP test completed');
  } catch (error) {
    console.error('Test failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await mailerService.closeAll();
  }
}

testSMTP();
