/**
 * Atomic Redis Lua-based rate limiter
 * 
 * Uses Lua scripts to ensure check-and-increment is atomic
 * Uses consistent UTC hourly windows (YYYYMMDDHH format)
 */
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
  nextWindowStart?: Date;
  currentWindow: string;
  resetAt?: Date; // When current window expires
}

/**
 * Lua script for atomic rate limit check and increment
 * 
 * KEYS[1]: rate limit key (rl:{senderId}:{YYYYMMDDHH})
 * ARGV[1]: hourly limit
 * ARGV[2]: TTL in seconds (7200 = 2 hours)
 * 
 * Returns: [allowed (1/0), new_count, existing_ttl]
 */
const CHECK_AND_INCREMENT_LUA = `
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
`;

/**
 * Lua script for atomic decrement (release slot)
 * Only decrements if count > 0 to prevent negative values
 * 
 * KEYS[1]: rate limit key
 * Returns: new_count after decrement (-1 if key doesn't exist)
 */
const DECREMENT_IF_POSITIVE_LUA = `
local key = KEYS[1]
local current = redis.call('GET', key)

if not current then
  return -1
end

local count = tonumber(current)
if count > 0 then
  return redis.call('DECR', key)
else
  return 0
end
`;

/**
 * Generate rate limit key for a sender at a specific hour
 * Uses UTC time for consistency across workers
 * Format: rl:{senderId}:{YYYYMMDDHH}
 */
function generateHourKey(senderId: string, timestamp?: Date): string {
  const date = timestamp || new Date();
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const hour = String(date.getUTCHours()).padStart(2, '0');
  return `rl:${senderId}:${year}${month}${day}${hour}`;
}

/**
 * Get the start of the next UTC hour
 */
function getNextHourStart(from?: Date): Date {
  const date = from || new Date();
  const next = new Date(date);
  next.setUTCHours(next.getUTCHours() + 1, 0, 0, 0);
  return next;
}

/**
 * Get the end of the current UTC hour
 */
function getCurrentHourEnd(from?: Date): Date {
  const date = from || new Date();
  const end = new Date(date);
  end.setUTCHours(end.getUTCHours(), 59, 59, 999);
  return end;
}

/**
 * Check rate limit and atomically increment if allowed
 * 
 * This is a SINGLE atomic operation using Lua script
 * 
 * @param senderId - Sender ID to rate limit
 * @param hourlyLimit - Optional batch-specific limit (capped by global max)
 * @returns RateLimitResult with allowed status and metadata
 */
export async function checkAndIncrementRateLimit(
  senderId: string,
  hourlyLimit?: number,
): Promise<RateLimitResult> {
  const globalMax = parseInt(env.MAX_EMAILS_PER_HOUR_PER_SENDER, 10);
  // Use the smaller of batch limit or global max (global max cannot be exceeded)
  const limit = hourlyLimit ? Math.min(hourlyLimit, globalMax) : globalMax;
  
  const hourKey = generateHourKey(senderId);
  const ttl = 7200; // 2 hours in seconds

  // Execute atomic Lua script
  const result = await redis.eval(
    CHECK_AND_INCREMENT_LUA,
    1,
    hourKey,
    limit.toString(),
    ttl.toString(),
  ) as [number, number, number];

  const [allowed, count] = result;

  if (allowed === 1) {
    return {
      allowed: true,
      count,
      limit,
      currentWindow: hourKey,
      resetAt: getCurrentHourEnd(),
    };
  } else {
    return {
      allowed: false,
      count,
      limit,
      currentWindow: hourKey,
      nextWindowStart: getNextHourStart(),
      resetAt: getCurrentHourEnd(),
    };
  }
}

/**
 * Release a rate limit slot (decrement counter)
 * Only use when send fails AFTER increment but BEFORE SMTP acceptance
 * 
 * SAFE USAGE:
 * - Pre-send validation failure
 * - Connection refused before SMTP handshake
 * - Worker error before attempting SMTP
 * 
 * UNSAFE USAGE (DO NOT CALL):
 * - After SMTP 2xx response (message accepted)
 * - After network timeout during send (ambiguous)
 * - After worker crash (can't determine if sent)
 * 
 * @param senderId - Sender ID
 * @param currentWindow - Optional window key (uses current if not provided)
 */
export async function releaseRateLimitSlot(
  senderId: string,
  currentWindow?: string,
): Promise<number> {
  const key = currentWindow || generateHourKey(senderId);

  // Execute atomic decrement
  const newCount = await redis.eval(
    DECREMENT_IF_POSITIVE_LUA,
    1,
    key,
  ) as number;

  if (newCount === -1) {
    console.warn(`Attempted to release slot for non-existent key: ${key}`);
    return 0;
  }

  return newCount;
}

/**
 * Get current rate limit count without incrementing
 * Use for monitoring/debugging only
 */
export async function getCurrentCount(senderId: string): Promise<number> {
  const key = generateHourKey(senderId);
  const count = await redis.get(key);
  return count ? parseInt(count, 10) : 0;
}

/**
 * Check if rate limit would be hit without incrementing
 * Use for pre-checks before batch scheduling
 */
export async function wouldExceedLimit(
  senderId: string,
  additionalEmails: number,
  hourlyLimit?: number,
): Promise<boolean> {
  const limit = hourlyLimit || parseInt(env.MAX_EMAILS_PER_HOUR_PER_SENDER, 10);
  const current = await getCurrentCount(senderId);
  return (current + additionalEmails) > limit;
}
