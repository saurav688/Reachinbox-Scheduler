import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import session from 'express-session';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { redis, disconnectRedis } from './config/redis.js';
import { passport } from './config/passport.js';
import { serverAdapter } from './config/bullBoard.js';
import { initializeIndex, backfillEmails } from './services/elasticsearch.js';
import { healthRouter } from './routes/health.js';
import { scheduleRouter } from './routes/schedule.js';
import authRouter from './routes/auth.js';
import emailsRouter from './routes/emails.js';
import sendersRouter from './routes/senders.js';
import searchRouter from './routes/search.js';
import slackRouter from './routes/slack.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requireAuth } from './middleware/auth.js';

const app = express();

// Trust proxy (for secure cookies behind reverse proxy)
app.set('trust proxy', 1);

// Middleware
app.use(helmet({
  contentSecurityPolicy: false, // Disable for Bull Board
}));

app.use(cors({
  origin: env.FRONTEND_URL,
  credentials: true, // Allow cookies
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session configuration
app.use(
  session({
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: env.NODE_ENV === 'production', // HTTPS only in production
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
      sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax', // 'none' for cross-site (Vercel + Railway)
    },
    store: undefined, // Use memory store for now (consider Redis in production)
  }),
);

// Passport initialization
app.use(passport.initialize());
app.use(passport.session());

// Routes
app.use(healthRouter);
app.use('/auth', authRouter);
app.use('/auth', slackRouter); // Slack OAuth routes
app.use('/api', scheduleRouter);
app.use('/api/emails', emailsRouter);
app.use('/api/senders', sendersRouter);
app.use('/api/search', searchRouter);
app.use('/api/slack', slackRouter); // Slack API routes

// Bull Board - Protected with auth
app.use('/admin/queues', requireAuth, serverAdapter.getRouter());

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Server lifecycle
let server: ReturnType<typeof app.listen> | null = null;

async function startServer(): Promise<void> {
  try {
    // Connect to services
    await connectDatabase();
    console.log('✅ Database connected');

    // Redis is already connected via config/redis.ts
    await redis.ping();
    console.log('✅ Redis connected');

    // Initialize Elasticsearch
    await initializeIndex();
    console.log('✅ Elasticsearch initialized');

    // Backfill existing emails to Elasticsearch (optional, non-blocking)
    setTimeout(async () => {
      try {
        await backfillEmails();
      } catch (error) {
        console.error('Backfill error:', error);
      }
    }, 5000);

    // Start server
    const port = parseInt(env.PORT, 10);
    server = app.listen(port, () => {
      console.log(`🚀 Server running on http://localhost:${port}`);
      console.log(`📊 Environment: ${env.NODE_ENV}`);
      console.log(`🔐 Google OAuth: ${env.GOOGLE_CALLBACK_URL}`);
      console.log(`📋 Bull Board: http://localhost:${port}/admin/queues`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

async function gracefulShutdown(signal: string): Promise<void> {
  console.log(`\n${signal} received, shutting down gracefully...`);
  
  if (server) {
    server.close(async () => {
      console.log('HTTP server closed');
      
      await disconnectDatabase();
      await disconnectRedis();
      
      console.log('All connections closed');
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
}

// Graceful shutdown handlers
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start the server
startServer();
