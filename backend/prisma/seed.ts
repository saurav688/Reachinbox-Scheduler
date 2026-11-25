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
  console.log('🌱 Seeding database...');

  // Create a test user (will be replaced with real Google OAuth users)
  const testUser = await prisma.user.upsert({
    where: { email: 'test@example.com' },
    update: {},
    create: {
      googleId: 'test-google-id',
      name: 'Test User',
      email: 'test@example.com',
      avatar: null,
    },
  });

  console.log('✅ Test user created:', testUser.email);

  // Create Ethereal SMTP senders
  const senderCount = 3;
  console.log(`\n📧 Creating ${senderCount} Ethereal SMTP accounts...`);
  console.log('(This may take a moment)\n');

  const createdAccounts: EtherealAccount[] = [];
  
  // Create distinct Ethereal accounts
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
      const sender = await prisma.sender.upsert({
        where: { email: account.user },
        update: {
          smtpHost: account.smtp.host,
          smtpPort: account.smtp.port,
          smtpUser: account.user,
          smtpPass: account.pass,
        },
        create: {
          userId: testUser.id,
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

  console.log('🌱 Seeding completed!\n');
}

main()
  .catch((error) => {
    console.error('Seeding failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
