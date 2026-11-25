# ReachInbox Email Scheduler

**Production Status:** Hybrid deployment - Frontend and backend API hosted on cloud platforms (Vercel + Railway), worker process runs locally with SSH tunnels to production databases due to Railway free tier SMTP port restrictions.

**Live URLs:**
- Frontend: https://reachinbox-scheduler-gold-one.vercel.app
- Backend API: https://reachinbox-scheduler-production-e7b524fd.up.railway.app
- Repository: https://github.com/saurav688/Reachinbox-Scheduler

A production-grade email scheduling system with persistent queues, distributed rate limiting, and real-time search capabilities.

## Table of Contents

- [Features](#features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Database Schema](#database-schema)
- [Project Structure](#project-structure)
- [Local Development](#local-development)
- [Production Deployment](#production-deployment)
- [API Endpoints](#api-endpoints)
- [Rate Limiting Implementation](#rate-limiting-implementation)
- [Persistence and Idempotency](#persistence-and-idempotency)
- [Testing](#testing)
- [Known Limitations](#known-limitations)
- [Technical Decisions](#technical-decisions)

## Features

### Verified - Local Development
✅ Google OAuth authentication  
✅ Rich text email composition (TipTap editor)  
✅ Batch email scheduling with CSV/TXT import  
✅ Multiple SMTP sender accounts per user  
✅ BullMQ delayed job processing  
✅ Redis-based atomic rate limiting  
✅ Automatic rescheduling when rate limits exceeded  
✅ Elasticsearch full-text and exact-match search  
✅ Slack OAuth integration  
✅ Slack rate limit notifications  
✅ Bull Board queue monitoring dashboard  
✅ Persistent queues (survive server restarts)  
✅ Atomic operations prevent duplicate sends  
✅ Worker crash recovery with reconciliation  

### Verified - Production
✅ Google OAuth authentication  
✅ Email composition and CSV import  
✅ Batch scheduling to database  
✅ SMTP sender account initialization  
✅ Queue persistence in Railway Redis  
✅ Email status tracking  

### Production Limitations
⚠️ Worker runs locally (Railway free tier blocks SMTP ports 25/465/587)  
⚠️ Elasticsearch not configured in production (search returns empty results)  
⚠️ Sessions use in-memory store (do not persist across backend restarts)  

## Technology Stack

### Backend
- **Runtime:** Node.js 20.x, TypeScript 5.6
- **Framework:** Express 4.21
- **Queue:** BullMQ 5.13 + ioredis 5.4
- **Database:** MySQL 8.0 + Prisma 5.20
- **Search:** Elasticsearch 8.11
- **Email:** Nodemailer 6.9 + Ethereal SMTP
- **Authentication:** Passport 0.7 (Google OAuth 2.0)
- **Validation:** Zod 3.23
- **Sessions:** express-session 1.18
- **Security:** Helmet 8.0, CORS 2.8

### Frontend
- **Framework:** React 18.3, TypeScript 5.6
- **Build Tool:** Vite 5.4
- **Styling:** Tailwind CSS 3.4
- **Routing:** React Router DOM 6.28
- **Rich Text:** TipTap 2.8
- **CSV Parsing:** PapaParse 5.4
- **Icons:** Lucide React 0.454

### Infrastructure
- **Local:** Docker Compose (Redis 7.2, MySQL 8.0, Elasticsearch 8.11)
- **Production Frontend:** Vercel
- **Production Backend:** Railway (MySQL, Redis)
- **Production Worker:** Local with SSH tunnels

## System Architecture

```mermaid
graph TD
    A[Browser] -->|HTTPS| B[Vercel Frontend]
    B -->|CORS API| C[Railway Backend Express]
    C -->|Prisma| D[Railway MySQL]
    C -->|BullMQ| E[Railway Redis AOF]
    F[Local Worker] -.SSH Tunnel.-> D
    F -.SSH Tunnel.-> E
    F -->|Process Jobs| G[Ethereal SMTP :587]
    F -->|Update Status| D
    F -.Optional.-> H[Slack Webhook]
    C -->|OAuth| I[Google OAuth 2.0]
    C -->|OAuth| J[Slack OAuth v2]
    
    style F fill:#ff9,stroke:#333,stroke-width:2px
    style G fill:#fcc,stroke:#333,stroke-width:2px
```

**Note:** Worker runs locally due to Railway free tier blocking outbound SMTP ports. SSH tunnels provide secure access to production MySQL (port 3308) and Redis (port 6380).

## Database Schema

### Tables

**users**  
- `id` (cuid, PK), `google_id` (unique), `email` (unique), `name`, `avatar`, `created_at`

**senders**  
- `id` (cuid, PK), `user_id` (FK → users), `email` (unique)
- `smtp_host`, `smtp_port`, `smtp_user`, `smtp_pass`, `created_at`

**emails**  
- `id` (cuid, PK), `user_id` (FK → users), `sender_id` (FK → senders)
- `recipient`, `subject`, `body` (HTML), `scheduled_at`, `sent_at`
- `status` (scheduled | processing | sent | failed | rate_limited)
- `error`, `batch_id`, `attempts`, `hourly_limit`, `created_at`
- **Index:** `(user_id, status, scheduled_at)`, `(batch_id)`

**slack_connections**  
- `id` (cuid, PK), `user_id` (unique, FK → users)
- `access_token`, `channel`, `created_at`

## Project Structure

```
reachinbox-scheduler/
├── docker-compose.yml           # Local Redis, MySQL, Elasticsearch
├── backend/
│   ├── prisma/
│   │   └── schema.prisma        # Data model definitions
│   ├── src/
│   │   ├── config/              # DB, Redis, Elasticsearch, Passport
│   │   ├── routes/              # Express routes (auth, schedule, emails, senders, slack, search)
│   │   ├── controllers/         # Request handlers
│   │   ├── services/            # Business logic (scheduler, rate limiter, email, slack, search)
│   │   ├── queue/               # BullMQ queue and Bull Board setup
│   │   ├── worker/              # Email processing logic
│   │   ├── middleware/          # Authentication, error handling
│   │   ├── types/               # TypeScript interfaces
│   │   ├── server.ts            # Express app entry point
│   │   └── worker.ts            # Worker process entry point
│   ├── add-senders-prod.ts      # Production SMTP account setup script
│   └── .env.worker.production.example  # Worker environment template
└── frontend/
    ├── src/
    │   ├── api/                 # Backend API client
    │   ├── components/
    │   │   ├── ui/              # Reusable UI components
    │   │   └── layout/          # Sidebar, SearchBar
    │   ├── features/            # Feature modules (auth, emails, compose)
    │   ├── pages/               # Route pages (Login, Dashboard, Compose, Scheduled, Sent)
    │   ├── hooks/               # Custom React hooks
    │   └── App.tsx              # Router and layout
    └── vercel.json              # Vercel SPA routing config
```

## Local Development

### Prerequisites
- Node.js 20.x or higher
- Docker and Docker Compose
- Git

### Installation

1. **Clone repository**
```bash
git clone https://github.com/saurav688/Reachinbox-Scheduler.git
cd reachinbox-scheduler
```

2. **Start infrastructure services**
```bash
docker-compose up -d
```

Verify services are healthy:
```bash
docker ps  # All containers should show "healthy" status
```

3. **Configure backend**
```bash
cd backend
npm install
```

Create `backend/.env`:
```bash
# Database
DATABASE_URL=mysql://reachinbox_user:reachinbox_pass@localhost:3307/reachinbox

# Redis
REDIS_URL=redis://localhost:6379

# Elasticsearch
ELASTICSEARCH_URL=http://localhost:9200

# Google OAuth - Get from https://console.cloud.google.com
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback

# Slack OAuth (optional) - Get from https://api.slack.com/apps
SLACK_CLIENT_ID=your_slack_client_id
SLACK_CLIENT_SECRET=your_slack_client_secret
SLACK_REDIRECT_URL=http://localhost:3000/auth/slack/callback

# Worker configuration
WORKER_CONCURRENCY=5
MIN_DELAY_BETWEEN_EMAILS_MS=1000
MAX_EMAILS_PER_HOUR_PER_SENDER=50

# Server
NODE_ENV=development
PORT=3000
SESSION_SECRET=your_random_session_secret
FRONTEND_URL=http://localhost:5173
```

4. **Run database migrations**
```bash
npx prisma migrate dev
npx prisma generate
```

5. **Configure frontend**
```bash
cd ../frontend
npm install
```

Create `frontend/.env`:
```bash
VITE_API_URL=http://localhost:3000
```

6. **Start development servers**

Terminal 1 (Backend):
```bash
cd backend
npm run dev
```

Terminal 2 (Worker):
```bash
cd backend
npm run worker
```

Terminal 3 (Frontend):
```bash
cd frontend
npm run dev
```

7. **Access application**
- Frontend: http://localhost:5173
- Backend API: http://localhost:3000
- Bull Board: http://localhost:3000/admin/queues (requires login)

8. **Initialize SMTP senders**

After logging in via Google OAuth, run:
```bash
cd backend
npx tsx add-senders-prod.ts your_email@gmail.com
```

This creates 3 Ethereal SMTP accounts for your user.

## Production Deployment

### Architecture Overview
- **Frontend:** Vercel (automatic deployment from `main` branch)
- **Backend:** Railway (MySQL, Redis, Express API)
- **Worker:** Local execution with SSH tunnels (SMTP port restriction workaround)

### Backend Deployment (Railway)

1. Create Railway project and provision:
   - MySQL database
   - Redis instance

2. Deploy backend service from repository
   - Configure build command: `cd backend && npm install && npm run build`
   - Configure start command: `cd backend && npm run start`

3. Set environment variables in Railway dashboard:
```bash
DATABASE_URL=<railway_mysql_url>
REDIS_URL=<railway_redis_url>
ELASTICSEARCH_URL=http://localhost:9200  # Placeholder (not used in production)
GOOGLE_CLIENT_ID=<your_google_client_id>
GOOGLE_CLIENT_SECRET=<your_google_client_secret>
GOOGLE_CALLBACK_URL=<your_railway_backend_url>/auth/google/callback
SLACK_CLIENT_ID=<optional>
SLACK_CLIENT_SECRET=<optional>
SLACK_REDIRECT_URL=<your_railway_backend_url>/auth/slack/callback
WORKER_CONCURRENCY=5
MIN_DELAY_BETWEEN_EMAILS_MS=1000
MAX_EMAILS_PER_HOUR_PER_SENDER=50
NODE_ENV=production
PORT=3000
SESSION_SECRET=<secure_random_string>
FRONTEND_URL=<your_vercel_url>
```

4. Run migrations:
```bash
railway shell
npx prisma migrate deploy
```

5. Initialize SMTP senders for new users:
```bash
railway shell
npx tsx add-senders-prod.ts user_email@example.com
```

### Frontend Deployment (Vercel)

1. Import repository in Vercel dashboard
2. Configure build settings:
   - **Framework:** Vite
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`

3. Set environment variable:
```bash
VITE_API_URL=<your_railway_backend_url>
```

### Worker Deployment (Local with Tunnels)

Since Railway free tier blocks SMTP ports (25, 465, 587), the worker must run locally:

1. **Install Railway CLI**
```bash
# Windows (PowerShell)
iwr https://railway.app/install.ps1 | iex

# macOS/Linux
curl -sSL https://railway.app/install.sh | sh
```

2. **Link to Railway project**
```bash
cd backend
railway link
```

3. **Create SSH tunnels**

Terminal 1 (MySQL tunnel):
```bash
railway connect MySQL --tunnel-only --port 3308
```

Terminal 2 (Redis tunnel):
```bash
railway connect Redis --tunnel-only --port 6380
```

4. **Configure worker environment**

Copy Railway environment variables:
```bash
railway shell
# Note: DATABASE_URL and REDIS_URL values
```

Create `backend/.env.worker.production`:
```bash
NODE_ENV=production

# Replace host and port in Railway URLs while preserving credentials:
# Original:  mysql://user:pass@host.railway.app:3306/db
# Modified:  mysql://user:pass@localhost:3308/db
DATABASE_URL=mysql://<user>:<pass>@localhost:3308/<database>

# Original:  redis://default:pass@host.railway.app:6379
# Modified:  redis://default:pass@localhost:6380
REDIS_URL=redis://default:<pass>@localhost:6380

# Placeholder (required by env validation)
ELASTICSEARCH_URL=http://localhost:9200

WORKER_CONCURRENCY=5
MIN_DELAY_BETWEEN_EMAILS_MS=1000
MAX_EMAILS_PER_HOUR_PER_SENDER=50
```

**PowerShell URL modification example:**
```powershell
$dbUrl = "mysql://user:pass@host.railway.app:3306/reachinbox"
$uri = [System.UriBuilder]$dbUrl
$uri.Host = "localhost"
$uri.Port = 3308
Write-Host $uri.Uri.AbsoluteUri
```

5. **Build and start worker**
```bash
cd backend
npm run build
npm run start:worker
```

The worker will:
- Connect to Railway MySQL via tunnel (localhost:3308)
- Connect to Railway Redis via tunnel (localhost:6380)
- Run reconciliation to pick up scheduled emails
- Process jobs and send emails via Ethereal SMTP

### Initializing SMTP Senders for New Users

When a reviewer registers with Google OAuth, run:

```bash
railway shell
npx tsx add-senders-prod.ts reviewer_email@example.com
```

This script:
- Creates 3 Ethereal SMTP test accounts
- Stores credentials in production database
- Prevents duplicates with idempotent checks

## API Endpoints

### Authentication
- `GET /auth/google` - Initiate Google OAuth flow
- `GET /auth/google/callback` - Google OAuth callback
- `GET /auth/me` - Get current user (session-based)
- `POST /auth/logout` - Destroy session

### Slack Integration
- `GET /auth/slack` - Initiate Slack OAuth flow
- `GET /auth/slack/callback` - Slack OAuth callback
- `GET /api/slack/status` - Get connection status (requires auth)
- `POST /api/slack/disconnect` - Revoke connection (requires auth)

### Email Scheduling
- `POST /api/schedule` - Schedule batch emails (requires auth)
  ```json
  {
    "senderId": "cuid",
    "recipients": ["email1@example.com", "email2@example.com"],
    "subject": "Subject line",
    "body": "<p>HTML content</p>",
    "scheduledStart": "2026-11-25T10:00:00Z",
    "delayBetweenEmails": 2000,
    "hourlyLimit": 30
  }
  ```

### Email Management
- `GET /api/emails?status=scheduled&q=search` - List emails (requires auth)
- `GET /api/emails/counts` - Get status counts (requires auth)
- `GET /api/emails/:id` - Get email details (requires auth)

### SMTP Senders
- `GET /api/senders` - List available sender accounts (requires auth)

### Search
- `GET /api/search?q=keyword` - Search emails (requires auth)

### Admin
- `GET /admin/queues` - Bull Board dashboard (requires auth)

### Health
- `GET /health` - Service health check (no auth)

## Rate Limiting Implementation

### Redis Lua Script Atomicity

Rate limiting uses Lua scripts executed atomically in Redis to prevent race conditions across distributed workers:

```lua
-- CHECK_AND_INCREMENT_LUA
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local ttl_seconds = tonumber(ARGV[2])

local current = redis.call('GET', key)
local count = 0

if current then
  count = tonumber(current)
end

if count >= limit then
  -- Over limit, do not increment
  local existing_ttl = redis.call('TTL', key)
  return {0, count, existing_ttl}
else
  -- Under limit, increment
  local new_count = redis.call('INCR', key)
  
  -- Set TTL only if this is the first increment
  if new_count == 1 then
    redis.call('EXPIRE', key, ttl_seconds)
  end
  
  local existing_ttl = redis.call('TTL', key)
  return {1, new_count, existing_ttl}
end
```

**Key format:** `rl:{senderId}:{YYYYMMDDHH}` (UTC hour window)

**TTL:** 2 hours (handles edge cases around hour boundaries)

### Overflow Handling

When rate limit is exceeded:

1. Worker calls Lua script, receives `allowed: false`
2. Worker updates database: `status = 'rate_limited'`, `scheduled_at = nextHourStart`
3. Worker calls `job.moveToDelayed(nextTimestamp, token)` to reschedule in BullMQ
4. Worker sends Slack notification (non-blocking, failures logged)
5. Worker throws `DelayedError` to signal successful deferral

No emails are dropped. All rate-limited emails reschedule to the next UTC hour window.

### Reconciliation

Worker runs reconciliation every 60 seconds:
- Finds database records with `status = 'scheduled'` or `status = 'rate_limited'`
- Checks if BullMQ job exists for each record
- Re-adds missing jobs (handles queue insertion failures, worker downtime)

Startup reconciliation runs immediately on worker boot.

## Persistence and Idempotency

### Preventing Duplicate Sends

1. **BullMQ Job ID:** `jobId = emailId` (queue rejects duplicate job IDs)
2. **Atomic Database Claim:**
   ```sql
   UPDATE emails 
   SET status = 'processing' 
   WHERE id = ? AND status = 'scheduled'
   ```
   Only one worker succeeds if multiple workers process the same job.

3. **Status Checks:** Worker skips emails already in `processing`, `sent`, or `failed` states.

### Restart Recovery

**Redis AOF Persistence:** Queue jobs persist across Redis restarts.

**Reconciliation:** On worker startup and every 60 seconds:
- Finds `scheduled` and `rate_limited` emails in database
- Re-adds missing BullMQ jobs
- Prevents job loss from queue insertion failures

**Stuck Email Detection:** On startup, worker identifies emails stuck in `processing` status for >5 minutes and logs warnings. These require manual investigation (worker may have crashed after SMTP accepted email but before database update).

### Exactly-Once SMTP Limitation

True exactly-once SMTP delivery is impossible without distributed transactions. If the worker crashes after SMTP accepts the email (2xx response) but before updating the database, the email remains in `processing` status. The system cannot determine if the email was delivered.

**Manual investigation required for stuck emails.**

## Testing

### Local Testing

1. Start all services (see [Local Development](#local-development))
2. Log in via Google OAuth
3. Initialize SMTP senders: `npx tsx add-senders-prod.ts your@email.com`
4. Navigate to Compose page
5. Upload CSV or enter recipients manually
6. Set delay (e.g., 2000ms) and hourly limit (e.g., 5 for testing)
7. Click "Schedule Batch"
8. Verify:
   - Database records created (`status = 'scheduled'`)
   - BullMQ jobs visible in Bull Board
   - Worker processes jobs and updates status to `sent`
   - Emails appear in Scheduled → Sent tabs
   - Search works (Elasticsearch indexed)

### Rate Limit Testing

Schedule 10 emails with `hourlyLimit: 5` and `delayBetweenEmails: 1000`:
- First 5 emails send immediately
- Emails 6-10 reschedule to next hour
- Slack notification sent (if configured)
- Database shows 5 emails with `status = 'sent'`, 5 with `status = 'rate_limited'`
- Wait 1 hour (or manually update `scheduled_at`), restart worker
- Remaining 5 emails send

### Restart Recovery Testing

1. Schedule batch with 10 emails, `delayBetweenEmails: 10000` (10s)
2. Wait for 2-3 emails to send
3. Stop worker (`Ctrl+C`)
4. Verify database: some `sent`, some `scheduled`
5. Restart worker: `npm run worker`
6. Observe reconciliation logs: re-adds missing jobs
7. Remaining emails send without duplicates

### Stuck Email Testing

1. Schedule email
2. Worker begins processing (database status = `processing`)
3. Force-kill worker process (simulate crash)
4. Restart worker
5. Check logs: warning about stuck email in `processing` status >5 minutes
6. Manually inspect: check Ethereal inbox, update status if confirmed sent

## Known Limitations

### Production Deployment
- **Worker requires local execution:** Railway free tier blocks outbound SMTP ports (25, 465, 587). Workaround uses SSH tunnels to production databases. Production-grade solution requires paid hosting or SMTP relay service (SendGrid, AWS SES).
- **Elasticsearch not configured:** Search returns empty results in production. Requires managed Elasticsearch service (Bonsai, Elastic Cloud) or self-hosted instance.
- **In-memory sessions:** Sessions do not persist across backend restarts. Users must re-authenticate. Production should use Redis session store (connect-redis).

### SMTP Delivery
- **Ethereal test SMTP only:** Emails sent to Ethereal fake SMTP (not real inboxes). Production requires real SMTP provider (SendGrid, Mailgun, AWS SES).
- **No TLS certificate validation:** Nodemailer configured with `rejectUnauthorized: false` for Ethereal compatibility. Production should enable strict TLS.

### Idempotency
- **Exactly-once delivery impossible:** Worker crash after SMTP acceptance but before database update leaves email in `processing` status. Cannot determine if delivered without manual investigation.
- **Post-send errors not retried:** Emails with ambiguous errors (timeouts, unknown exceptions after potential SMTP handshake) marked `failed` to prevent duplicates. May require manual retry.

### Rate Limiting
- **UTC hour windows only:** Rate limits reset at top of UTC hour, not rolling windows. Sending 50 emails at 10:59 and 50 at 11:01 is allowed.
- **No cross-sender limits:** Each sender has independent rate limits. User with 3 senders can send 3x the per-sender limit.

### Scalability
- **Single Elasticsearch node:** Development mode only. Production requires cluster with replicas.
- **No connection pooling limits:** Database and Redis connections unbounded. Production should configure pool limits.

### Security
- **CORS allows credentials:** Backend accepts credentials from `FRONTEND_URL` origin. Misconfiguration exposes session cookies.
- **No CSRF protection:** Session-based auth without CSRF tokens. Mitigated by `sameSite` cookie attribute.

## Technical Decisions

### Why BullMQ over cron?
- **Persistent delayed jobs:** Redis AOF ensures scheduled emails survive restarts.
- **Automatic retries:** BullMQ handles transient failures with exponential backoff.
- **Atomic job processing:** `jobId = emailId` prevents duplicate queue entries.
- **Concurrency control:** Worker processes N jobs in parallel with configurable limits.

### Why MySQL over PostgreSQL?
- **Railway free tier:** MySQL included in starter plan.
- **Prisma support:** Equivalent ORM experience across both databases.
- **Schema simplicity:** No advanced features (JSONB, arrays) required.

### Why Redis Lua scripts?
- **Atomic check-and-increment:** Prevents race conditions across distributed workers.
- **Performance:** Single round-trip to Redis (not GET → check → INCR).
- **Consistency:** Lua guarantees no other commands interleave.

### Why Elasticsearch over database full-text search?
- **Performance:** Inverted index faster than SQL `LIKE` queries.
- **Relevance scoring:** BM25 ranking for search results.
- **Fuzzy matching:** Typo tolerance and partial matches.
- **Scalability:** Horizontal scaling with sharding.

### Why Ethereal over real SMTP?
- **Safety:** No risk of sending test emails to real addresses.
- **Demo-friendly:** Preview URLs for all sent emails.
- **Free tier:** No costs during development.
- **Easy setup:** No domain verification or DNS records required.

### Why separate worker process?
- **Resource isolation:** Email sending does not block API requests.
- **Independent scaling:** Deploy multiple workers for throughput.
- **Failure isolation:** Worker crash does not affect backend API.
- **Deployment flexibility:** Worker runs locally while backend deploys to Railway.

### Why session-based auth over JWT?
- **Revocation:** Logout immediately invalidates session.
- **Smaller requests:** No token in every request header.
- **Passport.js integration:** Native support for session serialization.
- **Tradeoff:** Requires stateful backend (not suitable for serverless).

### Why Zod over Joi?
- **TypeScript-first:** Infers types from schemas.
- **Composable:** Schemas reusable across validation and types.
- **Performance:** Faster parsing than Joi.

### Why Vite over Create React App?
- **Fast HMR:** Sub-second hot module replacement.
- **Native ESM:** No bundling in development.
- **Optimized builds:** Rollup-based production builds.
- **Active maintenance:** CRA deprecated in favor of Vite/Next.js.

---

## License

MIT License - See LICENSE file for details

## Acknowledgments

Built as an internship assignment for ReachInbox. Demonstrates production-grade practices for queue-based systems, distributed rate limiting, and persistent scheduling.
