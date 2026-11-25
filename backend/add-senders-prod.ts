#!/usr/bin/env tsx
/**
 * Add Ethereal SMTP sender accounts for a user in production
 * Safe for Railway deployment - idempotent and non-destructive
 * 
 * Usage: 
 *   npx tsx add-senders-prod.ts <user-email>
 * 
 * Example:
 *   npx tsx add-senders-prod.ts sourav688tiwari@gmail.com
 */

import { PrismaClient } from '@prisma/client';
import * as nodemailer from 'nodemailer';

// Disable Nodemailer's Ethereal account caching
process.env.ETHEREAL_CACHE = 'no';

const prisma = new PrismaClient();

interface EtherealAccount {
  user: string;
  pass: string;
  smtp: {
    host: string;
    port: number;
  };
}

/**
 * Create a unique Ethereal account with retry logic
 * Nodemailer may return duplicate accounts, so we retry with delays
 */
async function createEtherealAccount(existingEmails: Set<string>, maxRetries: number = 5): Promise<EtherealAccount | null> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // Add delay between attempts to avoid Ethereal API caching
      if (attempt > 1) {
        const delay = attempt * 2000; // Exponential backoff: 2s, 4s, 6s, 8s, 10s
        console.log(`   Waiting ${delay}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }

      const testAccount = await nodemailer.createTestAccount();
      const email = testAccount.user;

      // Check if this email already exists in our set
      if (existingEmails.has(email)) {
        console.log(`   ⚠️  Attempt ${attempt}: Got duplicate email ${email}, retrying...`);
        continue;
      }

      // Success - unique account
      return {
        user: testAccount.user,
        pass: testAccount.pass,
        smtp: {
          host: testAccount.smtp.host,
          port: testAccount.smtp.port,
        },
      };
    } catch (error: any) {
      console.error(`   ❌ Attempt ${attempt} failed:`, error.message);
      if (attempt === maxRetries) {
        return null;
      }
    }
  }

  return null;
}

async function main(): Promise<void> {
  const userEmail = process.argv[2];
  
  if (!userEmail) {
    console.error('❌ Error: User email required');
    console.error('\nUsage: npx tsx add-senders-prod.ts <user-email>');
    console.error('Example: npx tsx add-senders-prod.ts user@example.com');
    process.exit(1);
  }

  console.log('🔍 Connecting to database...');
  
  // Find user
  const user = await prisma.user.findUnique({
    where: { email: userEmail },
    include: {
      senders: {
        select: { email: true },
      },
    },
  });

  if (!user) {
    console.error(`\n❌ User not found: ${userEmail}`);
    console.log('\n📋 Available users in database:');
    const users = await prisma.user.findMany({
      select: { email: true, name: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    
    if (users.length === 0) {
      console.log('  (No users found - try logging in via Google OAuth first)');
    } else {
      users.forEach((u) => console.log(`  - ${u.email} (${u.name})`));
    }
    process.exit(1);
  }

  console.log(`✅ Found user: ${user.name} (${user.email})`);
  console.log(`   User ID: ${user.id}`);

  // Check existing senders
  const existingCount = user.senders.length;
  console.log(`\n📧 Current sender accounts: ${existingCount}`);
  
  if (existingCount > 0) {
    user.senders.forEach((s, i) => console.log(`   ${i + 1}. ${s.email}`));
  }

  // Determine how many to create
  const targetCount = 3;
  const toCreate = Math.max(0, targetCount - existingCount);

  if (toCreate === 0) {
    console.log(`\n✅ User already has ${existingCount} sender(s). No action needed.`);
    console.log('\nTo add more senders anyway, delete existing ones first or modify targetCount.');
    process.exit(0);
  }

  console.log(`\n🌱 Creating ${toCreate} new Ethereal SMTP account(s)...`);
  console.log('(This may take a moment - ensuring unique accounts)\n');

  const createdAccounts: EtherealAccount[] = [];
  const existingEmailsSet = new Set<string>(user.senders.map(s => s.email));
  
  // Create Ethereal accounts with duplicate detection
  for (let i = 1; i <= toCreate; i++) {
    console.log(`📧 Creating account ${i}/${toCreate}...`);
    
    const account = await createEtherealAccount(existingEmailsSet);
    
    if (account) {
      // Add to set to prevent duplicates within this run
      existingEmailsSet.add(account.user);
      createdAccounts.push(account);
      console.log(`✅ Created unique Ethereal account: ${account.user}\n`);
    } else {
      console.error(`❌ Failed to create unique account ${i} after retries\n`);
    }
  }

  if (createdAccounts.length === 0) {
    console.error('\n❌ No Ethereal accounts created. Check network connectivity.');
    process.exit(1);
  }

  console.log(`\n💾 Storing ${createdAccounts.length} sender(s) in database...`);

  // Insert into database with duplicate check
  let successCount = 0;
  for (let i = 0; i < createdAccounts.length; i++) {
    const account = createdAccounts[i];
    
    // Double-check that this email doesn't already exist in DB
    const existingCheck = await prisma.sender.findUnique({
      where: { email: account.user },
    });

    if (existingCheck) {
      console.log(`⚠️  Sender ${i + 1} already exists: ${account.user} (skipping)`);
      continue;
    }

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

      successCount++;
      console.log(`✅ Sender ${i + 1} stored: ${sender.email}`);
      console.log(`   Host: ${sender.smtpHost}:${sender.smtpPort}`);
    } catch (error: any) {
      if (error.code === 'P2002') {
        console.error(`⚠️  Sender ${i + 1} duplicate constraint violation (${account.user})`);
      } else {
        console.error(`❌ Failed to store sender ${i + 1}:`, error.message);
      }
    }
  }

  console.log(`\n✅ Successfully added ${successCount}/${createdAccounts.length} sender(s)!`);
  console.log(`\n📬 View test emails at: https://ethereal.email/messages`);
  console.log(`   Login with any of the sender credentials above.`);
  console.log(`\n🎉 User ${userEmail} can now send emails from ${existingCount + successCount} account(s).`);
}

main()
  .catch((error) => {
    console.error('\n💥 Error:', error.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
