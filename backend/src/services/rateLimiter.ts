/**
 * Redis-based atomic rate limiter for email sending
 * 
 * Uses Lua scripts to ensure check-and-increment is atomic across distributed workers.
 * Uses consistent UTC hourly windows (YYYYMMDDHH format) to prevent timezone issues.
 * 
 * Key architectural decisions:
 * 1. Atomic operations prevent race conditions between concurrent workers
 * 2. UTC windows ensure consistency across distributed systems
 * 3. Per-batch limits stored in email records take precedence over global config
 * 4. Slot release only allowed for pre-SMTP errors to prevent duplicate sends
 * 5. 2-hour TTL on counters to handle edge cases around hour boundaries
 */

export {
  checkAndIncrementRateLimit,
  releaseRateLimitSlot,
  getCurrentCount,
  wouldExceedLimit,
} from './rateLimiterLua.js';

export type { RateLimitResult } from './rateLimiterLua.js';
