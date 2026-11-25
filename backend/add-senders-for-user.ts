import { PrismaClient } from '@prisma/client';
import nodemailer from 'nodemailer';

const prisma = new PrismaClient();

interface EtherealAccount {
  user: string;
  pass: string;
  smtp: {
    host: string;
    port: number;
  };
}

async function createEtherealAccount(): Promise<EtherealAccount> {
  const testAccount = await nodemailer.createTestAccount();
  return {
    user: testAccount.user,
    pass: testAccount.pass,
    smtp: {
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
    },
  };
}

async function main(): Promise<void> {
  const userEmail = process.argv[2];
  
  if (!userEmail) {
    console.error('Usage: npx tsx add-senders-for-user.ts <user-email>');
    process.exit(1);
  }

  console.log(`🔍 Finding user: ${userEmail}`);
  
  const user = await prisma.user.findUnique({
    where: { email: userEmail },
  });

  if (!user) {
    console.error(`❌ User not found: ${userEmail}`);
    console.log('\nAvailable users:');
    const users = await prisma.user.findMany({
      select: { email: true, name: true },
    });
    users.forEach((u) => console.log(`  - ${u.email} (${u.name})`));
    process.exit(1);
  }

  console.log(`✅ Found user: ${user.name} (${user.email})`);

  // Check existing senders
  const existingSenders = await prisma.sender.findMany({
    where: { userId: user.id },
    select: { email: true },
  });

  console.log(`\n📧 User currently has ${existingSenders.length} sender(s)`);
  existingSenders.forEach((s) => console.log(`  - ${s.email}`));

  // Create 3 Ethereal SMTP senders
  const senderCount = 3;
  console.log(`\n🌱 Creating ${senderCount} new Ethereal SMTP accounts...`);
  console.log('(This may take a moment)\n');

  const createdAccounts: EtherealAccount[] = [];
  
  for (let i = 1; i <= senderCount; i++) {
    try {
      const account = await createEtherealAccount();
      createdAccounts.push(account);
      console.log(`✅ Created Ethereal account ${i}: ${account.user}`);
    } catch (error) {
      console.error(`❌ Failed to create Ethereal account ${i}:`, error);
    }
  }

  // Insert into database
  for (let i = 0; i < createdAccounts.length; i++) {
    const account = createdAccounts[i];
    try {
      const sender = await prisma.sender.create({
        data: {
          userId: user.id,
          email: account.user,
          smtpHost: account.smtp.host,
          smtpPort: account.smtp.port,
          smtpUser: account.user,
          smtpPass: account.pass,
        },
      });

      console.log(`✅ Sender ${i + 1} stored:`, sender.email);
      console.log(`   Host: ${sender.smtpHost}:${sender.smtpPort}`);
      console.log(`   View emails: https://ethereal.email/messages\n`);
    } catch (error) {
      console.error(`❌ Failed to store sender ${i + 1}:`, error);
    }
  }

  console.log('✅ Senders added successfully!\n');
}

main()
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
