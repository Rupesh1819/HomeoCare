import { createHash } from "crypto";

type RateEntry = {
  timestamps: number[];
};

const globalStore = globalThis as unknown as {
  __clinicRateLimits?: Map<string, RateEntry>;
};

const buckets =
  globalStore.__clinicRateLimits ??
  (globalStore.__clinicRateLimits = new Map<string, RateEntry>());

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
  backend: "upstash-redis" | "in-memory" | "fail-closed";
  unavailable?: boolean;
};

/**
 * Resolves the environment key namespace so staging ("stg") and production ("prod")
 * can safely share a single Redis database without key collisions.
 */
export function getRateLimitKeyPrefix(): string {
  const configured = (process.env.RATE_LIMIT_KEY_PREFIX || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
  if (configured) return configured;
  return process.env.NODE_ENV === "production" ? "prod" : "dev";
}

/**
 * Hash rate-limit identifiers so emails/patient/IP strings are never persisted
 * in plaintext inside Redis keys, strictly namespaced by environment prefix.
 */
export function hashRateLimitKey(
  scope: string,
  rawKey: string,
  prefixOverride?: string
): string {
  const prefix =
    (prefixOverride || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") ||
    getRateLimitKeyPrefix();
  const digest = createHash("sha256")
    .update(`${prefix}:${scope}:${rawKey}`)
    .digest("hex")
    .slice(0, 32);
  return `clinic:rl:${prefix}:${scope}:${digest}`;
}

/**
 * Single-roundtrip atomic Redis Lua script for sliding/fixed-window rate limiting.
 * Prevents race conditions where INCR succeeds without an expiry (orphan keys) or
 * concurrent pipeline calls observe inconsistent PTTL state.
 */
const ATOMIC_RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))
else
  local ttl = redis.call("PTTL", KEYS[1])
  if ttl < 0 then
    redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))
  end
end
local final_ttl = redis.call("PTTL", KEYS[1])
return { current, final_ttl }
`.trim();

async function checkUpstashRedisLimit(
  hashedKey: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const url = process.env.UPSTASH_REDIS_REST_URL!;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN!;

  const resp = await fetch(`${url.replace(/\/+$/, "")}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      "EVAL",
      ATOMIC_RATE_LIMIT_LUA,
      "1",
      hashedKey,
      String(windowMs),
    ]),
    cache: "no-store",
  });

  if (!resp.ok) {
    throw new Error(`Upstash HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as {
    result?: [number | string, number | string];
    error?: string;
  };
  if (data?.error || !Array.isArray(data?.result)) {
    throw new Error(data?.error || "Invalid Upstash Lua EVAL response");
  }

  const count = Number(data.result[0] ?? 1);
  const ttlMs = Number(data.result[1] ?? windowMs);
  const effectiveTtl = ttlMs > 0 ? ttlMs : windowMs;

  if (count > maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil(effectiveTtl / 1000)),
      backend: "upstash-redis",
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - count),
    retryAfterSec: 0,
    backend: "upstash-redis",
  };
}

/**
 * Shared Redis/Upstash rate limiter.
 * In production (`NODE_ENV === "production"`), there is NO in-memory fallback:
 * missing Upstash credentials or Redis outages fail closed cleanly.
 * Outside production, `failClosed: true` also fails closed on Upstash outages.
 */
export async function checkRateLimit(
  scope: string,
  rawKey: string,
  maxRequests: number,
  windowMs: number,
  options?: { failClosed?: boolean }
): Promise<RateLimitResult> {
  const hashedKey = hashRateLimitKey(scope, rawKey);
  const isProd = process.env.NODE_ENV === "production";
  const hasUpstash = Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );

  if (hasUpstash) {
    try {
      return await checkUpstashRedisLimit(hashedKey, maxRequests, windowMs);
    } catch (err) {
      console.error("[rate-limit] Upstash backend error:", err);
      if (isProd || options?.failClosed) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: 60,
          backend: "fail-closed",
          unavailable: true,
        };
      }
    }
  } else if (isProd) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: 60,
      backend: "fail-closed",
      unavailable: true,
    };
  }

  // Non-production local development / unit-test fallback only
  const now = Date.now();
  const cutoff = now - windowMs;
  const entry = buckets.get(hashedKey) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t: number) => t > cutoff);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(hashedKey, entry);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
      backend: "in-memory",
    };
  }

  entry.timestamps.push(now);
  buckets.set(hashedKey, entry);

  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (v.timestamps.every((t: number) => t <= cutoff)) {
        buckets.delete(k);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - entry.timestamps.length),
    retryAfterSec: 0,
    backend: "in-memory",
  };
}
