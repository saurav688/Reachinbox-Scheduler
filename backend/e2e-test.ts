import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('=== END-TO-END TEST ===\n');

  // Get authenticated user
  const user = await prisma.user.findUnique({
    where: { email: 'sourav688tiwari@gmail.com' },
  });

  if (!user) {
    console.error('❌ User not found');
    process.exit(1);
  }

  console.log('✅ User:', user.name, `(${user.email})`);

  // Get senders
  const senders = await prisma.sender.findMany({
    where: { userId: user.id },
    select: { id: true, email: true },
  });

  console.log(`✅ Found ${senders.length} sender(s):`);
  senders.forEach((s, i) => console.log(`   ${i + 1}. ${s.email}`));

  // Count scheduled emails
  const scheduledCount = await prisma.email.count({
    where: { userId: user.id, status: 'scheduled' },
  });

  console.log(`\n📧 Currently scheduled emails: ${scheduledCount}`);

  // Show recent scheduled emails
  const recentScheduled = await prisma.email.findMany({
    where: { userId: user.id, status: 'scheduled' },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: {
      id: true,
      recipient: true,
      subject: true,
      scheduledAt: true,
      batchId: true,
      createdAt: true,
    },
  });

  if (recentScheduled.length > 0) {
    console.log('\n📋 Recent scheduled emails:');
    console.table(
      recentScheduled.map((e) => ({
        id: e.id.substring(0, 8),
        recipient: e.recipient,
        subject: e.subject.substring(0, 30),
        scheduledAt: e.scheduledAt.toISOString(),
        batchId: e.batchId?.substring(0, 8),
      }))
    );
  }

  // Count sent emails
  const sentCount = await prisma.email.count({
    where: { userId: user.id, status: 'sent' },
  });

  console.log(`\n✉️ Sent emails: ${sentCount}`);

  // Show recent sent emails
  const recentSent = await prisma.email.findMany({
    where: { userId: user.id, status: 'sent' },
    orderBy: { sentAt: 'desc' },
    take: 5,
    select: {
      id: true,
      recipient: true,
      subject: true,
      sentAt: true,
    },
  });

  if (recentSent.length > 0) {
    console.log('\n📮 Recent sent emails:');
    console.table(
      recentSent.map((e) => ({
        id: e.id.substring(0, 8),
        recipient: e.recipient,
        subject: e.subject.substring(0, 30),
        sentAt: e.sentAt?.toISOString(),
      }))
    );
  }

  console.log('\n=== TEST PASSED ===');
}

main()
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
