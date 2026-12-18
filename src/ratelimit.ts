// Per-IP sliding-window limiter for the public transports (Workers edge and
// local HTTP). Deliberately per-process/per-isolate memory: sharing counters
// through KV would burn the free write quota in minutes, and for
// abuse-throttling a per-isolate window is enough - any single isolate seeing
// 20 requests a minute from one address is a flood, not a user.
//
// The budget lives in the code, not in a dashboard rule: one place to read,
// one place to change, and the same guard for anyone who deploys this
// from source.

import {
  RATE_LIMIT_MAX_REQUESTS,
  RATE_LIMIT_MAX_TRACKED_IPS,
  RATE_LIMIT_WINDOW_MS,
} from "./config.js";

export interface RateLimitVerdict {
  allowed: boolean;
  retryAfterMs: number;
}

export function createRateLimiter(
  maxRequests: number = RATE_LIMIT_MAX_REQUESTS,
  windowMs: number = RATE_LIMIT_WINDOW_MS,
  maxTrackedIps: number = RATE_LIMIT_MAX_TRACKED_IPS
): (ip: string, now?: number) => RateLimitVerdict {
  const hits = new Map<string, number[]>();
  return (ip: string, now: number = Date.now()): RateLimitVerdict => {
    const key = ip || "unknown";
    const windowStart = now - windowMs;
    let arr = hits.get(key);
    if (!arr) {
      arr = [];
      hits.set(key, arr);
    }
    while (arr.length && arr[0] <= windowStart) arr.shift();
    if (arr.length >= maxRequests) {
      // A refused request does not refresh this address's LRU position.
      return { allowed: false, retryAfterMs: Math.max(1, arr[0] + windowMs - now) };
    }
    arr.push(now);
    // Keep Map order as least-recently-used: re-insert the key on every
    // allowed hit. Bound memory by dropping expired windows first, then the
    // least recently used address (never the one just used).
    hits.delete(key);
    hits.set(key, arr);
    if (hits.size > maxTrackedIps) {
      for (const [k, times] of hits) {
        if (times.length === 0 || times[times.length - 1] <= windowStart) hits.delete(k);
        if (hits.size <= maxTrackedIps) break;
      }
      while (hits.size > maxTrackedIps) {
        const oldest = hits.keys().next();
        if (oldest.done || oldest.value === key) break;
        hits.delete(oldest.value);
      }
    }
    return { allowed: true, retryAfterMs: 0 };
  };
}

// Built from the same constant the limiter uses, so a budget change cannot
// leave the message quoting a number that is no longer true.
export const RATE_LIMIT_MESSAGE =
  `Too many requests from this address (${RATE_LIMIT_MAX_REQUESTS} per minute). A normal agent session ` +
  "never comes close - wait a moment and retry, or run your own instance instead of hammering this one.";
