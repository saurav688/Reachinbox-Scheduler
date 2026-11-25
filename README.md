# ReachInbox Email Scheduler

A production-grade email scheduling platform with rate limiting, persistent queues, Elasticsearch search, and Slack notifications. Built for the ReachInbox internship assignment.

## 🏗️ Architecture

### Tech Stack

**Backend:**
- Node.js + Express + TypeScript (strict mode)
- BullMQ + Redis (AOF persistence) for job queuing
- MySQL + Prisma ORM for database
- Elasticsearch for email search
- Nodemailer + Ethereal SMTP (fake email provider)
- Passport.js for Google OAuth 2.0

**Frontend:**
- React 18 + Vite + TypeScript
- Tailwind CSS (custom design system)
- TipTap rich text editor
- React Router DOM
- PapaParse for CSV uploads

**Infrastructure:**
- Docker Compose for orchestration
- Redis (AOF enabled, 512MB memory limit)
- MySQL 8.0 with persistent volumes
- Elasticsearch 8.11 single-node
- Nginx for frontend serving

### System Design

```
┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│   Browser   │◄────►│   Frontend   │◄────►│   Backend   │
│  (React)    │      │   (Nginx)    │      │  (Express)  │
└─────────────┘      └──────────────┘      └──────┬──────┘
                                                   │
                                    ┌──────────────┼──────────────┐
                                    ▼              ▼              ▼
                              ┌─────────┐    ┌─────────┐   ┌──────────┐
                              │  MySQL  │    │  Redis  │   │   ES     │
                              │   DB    │    │  Queue  │   │  Search  │
                              └─────────┘    └────┬────┘   └──────────┘
                                                  │
                                                  ▼
                                            ┌──────────┐
                                            │  Worker  │
                                            │ Process  │
                                            └──────────┘
```

## ✨ Core Features

### 1. Email Scheduling
- Batch scheduling with configurable delay between emails
- Persistent queue (survives server restarts)
- Idempotent job processing (jobId = emailId)
- Database-first architecture (source of truth)

### 2. Rate Limiting
- Per-sender hourly limits using Redis atomic operations
- Automatic rescheduling when limit hit (never drops emails)
- Distributed-safe (works across multiple workers)
- Sliding window implementation with TTL

### 3. Elasticsearch Search
- Full-text search on subject and body
- Exact and partial email address matching
- Wildcard support with boosting (exact > partial > text)
- Real-time indexing with status updates

### 4. Slack Integration
- OAuth 2.0 authentication
- Real-time rate limit notifications
- One notification per sender per hour window
- Graceful degradation (failures don't block emails)

### 5. Persistence & Recovery
- AOF-enabled Redis (1-second fsync)
- MySQL with InnoDB transactions
- Queue reconciliation on worker startup
- Stuck email detection and reporting

### 6. Idempotency
- Atomic database row claiming: `UPDATE ... WHERE status='scheduled'`
- BullMQ job deduplication via jobId
- Retry-safe design (crashes don't duplicate sends)

## 🚀 Quick Start

### Local Development

1. **Clone and install:**
```bash
git clone <repository-url>
cd reachinbox-scheduler
cd backend && npm install
cd ../frontend && npm install
```

2. **Start infrastructure:**
```bash
docker-compose up -d
```

3. **Configure environment:**
```bash
cd backend
cp .env.example .env
# Edit .env with your Google OAuth credentials
```

4. **Run database migrations:**
```bash
cd backend
npx prisma migrate deploy
npx prisma generate
```

5. **Start services:**
```bash
# Terminal 1 - Backend
cd backend
npm run dev

# Terminal 2 - Worker
cd backend
npm run worker

# Terminal 3 - Frontend
cd frontend
npm run dev
```

6. **Access the application:**
- Frontend: http://localhost:5173
- Backend API: http://localhost:3000
- Bull Board: http://localhost:3000/admin/queues

### Production Deployment

**Platform:** Vercel (frontend) + Railway (backend)

See **[DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)** for complete deployment instructions.

**Quick Summary:**
- Frontend: Deploy to Vercel (automatic from GitHub)
- Backend: Deploy to Railway with MySQL + Redis + Elasticsearch
- Worker: Run locally (Railway free tier blocks SMTP ports) or upgrade to Railway Pro
- Total Cost: **$0/month** for demo (using free tiers + $5 Railway credit)

## 📋 API Endpoints

### Authentication
- `GET /auth/google` - Initiate Google OAuth
- `GET /auth/google/callback` - OAuth callback
- `GET /auth/me` - Get current user
- `POST /auth/logout` - Logout

### Slack
- `GET /auth/slack` - Initiate Slack OAuth
- `GET /auth/slack/callback` - Slack OAuth callback

### Emails
- `POST /api/schedule` - Schedule batch of emails
- `GET /api/emails` - List emails (with pagination and filters)
- `GET /api/emails/counts` - Get status counts
- `GET /api/emails/:id` - Get email details
- `GET /api/search?q=&status=` - Search emails

### Senders
- `GET /api/senders` - List available SMTP senders

### Admin
- `GET /admin/queues` - Bull Board queue management UI
- `GET /health` - Health check endpoint

## 🔧 Configuration

### Environment Variables

**Required:**
- `DATABASE_URL` - MySQL connection string
- `REDIS_URL` - Redis connection string
- `SESSION_SECRET` - Secure random string (32+ bytes)
- `GOOGLE_CLIENT_ID` - Google OAuth client ID
- `GOOGLE_CLIENT_SECRET` - Google OAuth secret
- `GOOGLE_CALLBACK_URL` - OAuth callback URL
- `FRONTEND_URL` - Frontend application URL

**Optional:**
- `SLACK_CLIENT_ID` - Slack OAuth client ID
- `SLACK_CLIENT_SECRET` - Slack OAuth secret
- `SLACK_REDIRECT_URL` - Slack OAuth redirect URL
- `WORKER_CONCURRENCY` - Worker job concurrency (default: 5)
- `MIN_DELAY_BETWEEN_EMAILS_MS` - Minimum delay (default: 1000)
- `MAX_EMAILS_PER_HOUR_PER_SENDER` - Default rate limit (default: 50)

### Rate Limiting

The rate limiter uses Redis atomic operations to ensure distributed safety:

```typescript
// Redis key: rl:{senderId}:{YYYYMMDDHH}
const hourWindow = getHourWindow(now);
const key = `rl:${senderId}:${hourWindow}`;

// Atomic increment
const count = await redis.incr(key);
if (count === 1) {
  await redis.expire(key, 7200); // 2 hours TTL
}

if (count > hourlyLimit) {
  // Reschedule to next hour
  const nextHour = getNextHourStart(now);
  await rescheduleJob(emailId, nextHour);
  await redis.decr(key); // Release counter
}
```

**Key features:**
- Atomic operations prevent race conditions
- TTL prevents memory leaks
- Graceful rescheduling (never drops emails)
- One Slack notification per sender per hour

### Idempotency

Emails are never sent twice, even on crashes or retries:

1. **Job deduplication:** `jobId = emailId` (BullMQ rejects duplicates)
2. **Atomic claiming:**
```sql
UPDATE emails 
SET status = 'processing' 
WHERE id = ? AND status = 'scheduled'
```
3. **Recovery:** On boot, reset stuck `processing` rows to `scheduled`

### Concurrency

**Worker concurrency:** `WORKER_CONCURRENCY=5` (default)
- Controls parallel job processing
- Higher values = faster throughput
- Monitor CPU/memory usage

**BullMQ delayed jobs:**
- Each email is a separate delayed job
- Scheduled based on `scheduledAt` timestamp
- Delay between emails configured per batch

## 🗄️ Database Schema

### Users
- `id` (PK), `google_id`, `email`, `name`, `avatar`, `created_at`

### Senders
- `id` (PK), `user_id` (FK), `email`, `smtp_host`, `smtp_port`, `smtp_user`, `smtp_pass`

### Emails
- `id` (PK), `user_id` (FK), `sender_id` (FK), `recipient`, `subject`, `body`
- `scheduled_at`, `sent_at`, `status`, `error`, `batch_id`, `attempts`
- `hourly_limit`, `delay_between_emails`, `created_at`

**Indexes:**
- `emails(user_id, status, scheduled_at)` - List queries
- `emails(batch_id)` - Batch operations

### Slack Connections
- `id` (PK), `user_id` (FK), `access_token`, `channel`, `created_at`

## 🔍 Search Implementation

Elasticsearch query structure:

```typescript
{
  bool: {
    must: [
      { term: { userId } },                    // Ownership filter
      { term: { status } },                    // Status filter (optional)
      {
        bool: {
          should: [
            { term: { recipient } },           // Exact match (boost: 3.0)
            { wildcard: { recipient: `*${q}*` } }, // Partial (boost: 2.0)
            { multi_match: {                   // Text search
                query: q,
                fields: ['subject^2', 'body', 'senderEmail'],
                fuzziness: 'AUTO'
              }
            }
          ],
          minimum_should_match: 1
        }
      }
    ]
  }
}
```

## 📦 Docker Volumes

**Persistent data:**
- `reachinbox-redis-data` - Redis AOF and RDB files
- `reachinbox-mysql-data` - MySQL database files
- `reachinbox-es-data` - Elasticsearch indices

**Backup strategy:**
```bash
# Backup volumes
docker run --rm -v reachinbox-mysql-data:/data -v $(pwd):/backup alpine tar czf /backup/mysql-backup.tar.gz /data

# Restore volumes
docker run --rm -v reachinbox-mysql-data:/data -v $(pwd):/backup alpine tar xzf /backup/mysql-backup.tar.gz -C /
```

## 🧪 Testing

### Manual Testing

1. **Schedule emails:**
```bash
cd backend
npx tsx src/scripts/testSchedule.ts
```

2. **Test rate limiting:**
```bash
cd backend
npx tsx src/scripts/testRateLimit.ts
```

3. **Test SMTP connectivity:**
```bash
cd backend
npx tsx src/scripts/testSMTP.ts
```

4. **Test idempotency:**
```bash
cd backend
npx tsx src/scripts/testQueueIdempotency.ts
```

### Health Checks

```bash
# Backend health
curl http://localhost:3000/health

# Redis health
docker exec reachinbox-redis redis-cli ping

# MySQL health
docker exec reachinbox-mysql mysqladmin ping -u root -prootpass

# Elasticsearch health
curl http://localhost:9200/_cluster/health
```

## 🚨 Known Limitations

1. **Ethereal SMTP only:** Uses fake SMTP (Ethereal.email) for safety. For production, replace with real SMTP (SendGrid, AWS SES, etc.)

2. **Single Elasticsearch node:** Not suitable for high availability. Use cluster for production.

3. **In-memory sessions:** Sessions stored in memory. For multi-instance deployments, use Redis session store.

4. **No attachment support:** Current implementation only supports HTML email bodies.

5. **Basic error recovery:** Emails in `processing` state for >5 minutes require manual investigation.

6. **No email/password auth:** Only Google OAuth supported.

## 🐛 Troubleshooting

### Worker not processing jobs
```bash
# Check worker logs
docker logs -f reachinbox-worker

# Check queue status
# Visit: http://localhost:3000/admin/queues

# Reconcile queue
docker exec -it reachinbox-backend sh -c "node -e 'require(\"./dist/services/schedulerService.js\").schedulerService.reconcileQueue()'"
```

### Elasticsearch mapping issues
```bash
# Reindex all emails
docker exec -it reachinbox-backend sh -c "npx tsx -e 'import(\"./src/services/elasticsearch.js\").then(es => es.backfillEmails())'"
```

### Rate limiting not working
```bash
# Check Redis connection
docker exec reachinbox-redis redis-cli ping

# Check rate limit keys
docker exec reachinbox-redis redis-cli KEYS "rl:*"

# Check current count
docker exec reachinbox-redis redis-cli GET "rl:sender-id:2024112410"
```

## 📄 License

This project was created for the ReachInbox internship assignment.

## 👥 Authors

- **Developer:** Sourav Tiwari
- **Assignment:** ReachInbox Email Scheduler

## 🔗 Links

- **Demo Video:** [YouTube Link]
- **Repository:** https://github.com/saurav688/Reachinbox-Schedule
- **Live Demo:** [Deployment URL]
