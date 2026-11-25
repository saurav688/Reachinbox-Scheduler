import { Router } from 'express';
import { prisma } from '../config/db.js';
import { redis } from '../config/redis.js';
import { elasticsearch } from '../config/elasticsearch.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  const checks = {
    database: 'unknown',
    redis: 'unknown',
    elasticsearch: 'unknown',
  };

  let allHealthy = true;

  // Check MySQL
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = 'ok';
  } catch (error) {
    checks.database = 'error';
    allHealthy = false;
  }

  // Check Redis
  try {
    const pong = await redis.ping();
    checks.redis = pong === 'PONG' ? 'ok' : 'error';
  } catch (error) {
    checks.redis = 'error';
    allHealthy = false;
  }

  // Check Elasticsearch
  try {
    const health = await elasticsearch.cluster.health();
    checks.elasticsearch = health.status === 'red' ? 'degraded' : 'ok';
  } catch (error) {
    checks.elasticsearch = 'error';
    allHealthy = false;
  }

  const status = allHealthy ? 'ok' : 'degraded';
  const statusCode = allHealthy ? 200 : 503;

  res.status(statusCode).json({
    status,
    checks,
    timestamp: new Date().toISOString(),
  });
});
