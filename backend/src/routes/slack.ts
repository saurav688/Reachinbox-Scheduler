/**
 * Slack OAuth and notification routes
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import crypto from 'crypto';

const router = Router();

// Store state tokens temporarily (in production, use Redis)
const stateStore = new Map<string, { userId: string; timestamp: number }>();

// Clean up old state tokens (older than 10 minutes)
setInterval(() => {
  const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
  for (const [state, data] of stateStore.entries()) {
    if (data.timestamp < tenMinutesAgo) {
      stateStore.delete(state);
    }
  }
}, 60000);

/**
 * GET /auth/slack
 * Initiate Slack OAuth flow
 */
router.get('/slack', requireAuth, (req, res) => {
  // Check if Slack is configured
  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET || !env.SLACK_REDIRECT_URL) {
    return res.status(503).json({ error: 'Slack integration not configured' });
  }

  const userId = req.user!.id;
  
  // Generate state token for CSRF protection
  const state = crypto.randomBytes(32).toString('hex');
  stateStore.set(state, { userId, timestamp: Date.now() });

  const scope = 'incoming-webhook';
  const redirectUri = env.SLACK_REDIRECT_URL;

  const authUrl = `https://slack.com/oauth/v2/authorize?client_id=${env.SLACK_CLIENT_ID}&scope=${scope}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`;

  return res.redirect(authUrl);
});

/**
 * GET /auth/slack/callback
 * Slack OAuth callback
 */
router.get('/slack/callback', async (req, res) => {
  const { code, state } = req.query;

  if (!code || !state) {
    return res.redirect(`${env.FRONTEND_URL}?slack_error=missing_params`);
  }

  // Verify state token
  const stateData = stateStore.get(state as string);
  if (!stateData) {
    return res.redirect(`${env.FRONTEND_URL}?slack_error=invalid_state`);
  }

  stateStore.delete(state as string);
  const userId = stateData.userId;

  try {
    // Exchange code for access token
    const tokenResponse = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: env.SLACK_CLIENT_ID!,
        client_secret: env.SLACK_CLIENT_SECRET!,
        code: code as string,
        redirect_uri: env.SLACK_REDIRECT_URL!,
      }),
    });

    const tokenData: any = await tokenResponse.json();

    if (!tokenData.ok) {
      console.error('Slack OAuth error:', tokenData.error);
      return res.redirect(`${env.FRONTEND_URL}?slack_error=${tokenData.error}`);
    }

    // Extract webhook information
    const webhookUrl = tokenData.incoming_webhook?.url;
    const webhookChannel = tokenData.incoming_webhook?.channel;

    if (!webhookUrl) {
      return res.redirect(`${env.FRONTEND_URL}?slack_error=no_webhook`);
    }

    // Store connection in database (upsert)
    // Note: Webhook URL is stored as access token for simplicity
    await prisma.slackConnection.upsert({
      where: { userId },
      create: {
        userId,
        accessToken: webhookUrl, // Store webhook URL securely
        channel: webhookChannel || 'unknown',
      },
      update: {
        accessToken: webhookUrl,
        channel: webhookChannel || 'unknown',
      },
    });

    console.log(`✅ Slack connected for user ${userId}: ${webhookChannel}`);

    res.redirect(`${env.FRONTEND_URL}?slack_success=1`);
  } catch (error) {
    console.error('Slack callback error:', error);
    res.redirect(`${env.FRONTEND_URL}?slack_error=server_error`);
  }
});

/**
 * GET /api/slack/status
 * Get current Slack connection status
 */
router.get('/status', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;

    const connection = await prisma.slackConnection.findUnique({
      where: { userId },
      select: {
        channel: true,
        createdAt: true,
      },
    });

    if (!connection) {
      return res.json({ connected: false });
    }

    return res.json({
      connected: true,
      channel: connection.channel,
      connectedAt: connection.createdAt.toISOString(),
    });
  } catch (error) {
    console.error('Get Slack status error:', error);
    return res.status(500).json({ error: 'Failed to get Slack status' });
  }
});

/**
 * POST /api/slack/disconnect
 * Disconnect Slack integration
 */
router.post('/disconnect', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;

    await prisma.slackConnection.delete({
      where: { userId },
    });

    console.log(`🔌 Slack disconnected for user ${userId}`);

    return res.json({ success: true, message: 'Slack disconnected' });
  } catch (error) {
    if ((error as any).code === 'P2025') {
      // Record not found
      return res.json({ success: true, message: 'No Slack connection found' });
    }
    console.error('Disconnect Slack error:', error);
    return res.status(500).json({ error: 'Failed to disconnect Slack' });
  }
});

export default router;
