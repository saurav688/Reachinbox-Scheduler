/**
 * Slack notification service
 */
import { prisma } from '../config/db.js';
import { redis } from '../config/redis.js';

export interface RateLimitNotification {
  userId: string;
  senderEmail: string;
  hourlyLimit: number;
  currentCount: number;
  window: string; // YYYYMMDDHH
  nextWindow: Date;
}

class SlackService {
  /**
   * Send rate limit notification to user's Slack channel
   * Uses Redis to prevent duplicate notifications per user+sender+window
   */
  async sendRateLimitNotification(params: RateLimitNotification): Promise<boolean> {
    try {
      const { userId, senderEmail, hourlyLimit, currentCount, window, nextWindow } = params;

      // Deduplication key: user + sender + window
      const guardKey = `slack_sent:${userId}:${senderEmail}:${window}`;
      const alreadySent = await redis.set(guardKey, '1', 'EX', 7200, 'NX');

      if (!alreadySent) {
        console.log(`⏭️ Slack notification already sent for ${senderEmail} in window ${window}`);
        return false;
      }

      // Get user's Slack connection
      const connection = await prisma.slackConnection.findUnique({
        where: { userId },
      });

      if (!connection) {
        console.log(`ℹ️ No Slack connection for user ${userId}, skipping notification`);
        return false;
      }

      // Webhook URL is stored in accessToken field
      const webhookUrl = connection.accessToken;

      // Format message
      const message = {
        text: `🚦 *ReachInbox Rate Limit Alert*`,
        blocks: [
          {
            type: 'header',
            text: {
              type: 'plain_text',
              text: '🚦 Rate Limit Reached',
              emoji: true,
            },
          },
          {
            type: 'section',
            fields: [
              {
                type: 'mrkdwn',
                text: `*Sender:*\n${senderEmail}`,
              },
              {
                type: 'mrkdwn',
                text: `*Hourly Limit:*\n${hourlyLimit} emails/hour`,
              },
              {
                type: 'mrkdwn',
                text: `*Current Count:*\n${currentCount} emails`,
              },
              {
                type: 'mrkdwn',
                text: `*Next Window:*\n${nextWindow.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC`,
              },
            ],
          },
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `The sender *${senderEmail}* has reached its hourly limit of ${hourlyLimit} emails. Remaining emails have been automatically rescheduled to the next hour window.`,
            },
          },
          {
            type: 'context',
            elements: [
              {
                type: 'mrkdwn',
                text: `⏰ Timestamp: ${new Date().toISOString()}`,
              },
            ],
          },
        ],
      };

      // Send to Slack webhook
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(message),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`❌ Slack webhook error (${response.status}):`, errorText);
        return false;
      }

      console.log(`✅ Slack notification sent to ${connection.channel}: Rate limit for ${senderEmail}`);
      return true;
    } catch (error) {
      // Slack failures must never break email sending
      console.error('❌ Slack notification failed (non-fatal):', error);
      return false;
    }
  }

  /**
   * Test Slack connection by sending a welcome message
   */
  async sendTestMessage(userId: string): Promise<boolean> {
    try {
      const connection = await prisma.slackConnection.findUnique({
        where: { userId },
      });

      if (!connection) {
        return false;
      }

      const webhookUrl = connection.accessToken;

      const message = {
        text: '✅ ReachInbox Scheduler Connected!',
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: '✅ *ReachInbox Email Scheduler* is now connected to your Slack workspace!\n\nYou will receive notifications here when your senders reach their hourly rate limits.',
            },
          },
        ],
      };

      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(message),
      });

      return response.ok;
    } catch (error) {
      console.error('Test Slack message failed:', error);
      return false;
    }
  }
}

export const slackService = new SlackService();
