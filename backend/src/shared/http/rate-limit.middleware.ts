import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { TooManyRequestsAppError } from '../errors/app-error.js';
import { env } from '../infrastructure/env.js';

export interface RateLimitOptions {
  /** Window duration in milliseconds */
  windowMs: number;
  /** Maximum requests allowed within the window per key */
  maxRequests: number;
  /** Bucket prefix so distinct routes do not share counters */
  bucket: string;
  /** Optional custom Vietnamese message */
  message?: string;
  /** Set true in unit tests that specifically verify rate limiting */
  enforceInTest?: boolean;
  /** Optional custom key extractor (defaults to IP or authenticated user ID) */
  keyGenerator?: (req: Request) => string;
}

interface HitBucket {
  timestamps: number[];
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const store = new Map<string, HitBucket>();
  const maxEntries = 5_000;

  // Periodic cleanup to avoid unbounded memory growth under scanning
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, bucket] of store.entries()) {
      bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
      if (bucket.timestamps.length === 0) {
        store.delete(key);
      }
    }
  }, Math.max(30_000, options.windowMs));
  cleanupTimer.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    if (env.NODE_ENV === 'test' && !options.enforceInTest) {
      return next();
    }

    const now = Date.now();
    const cutoff = now - options.windowMs;
    const rawKey = options.keyGenerator
      ? options.keyGenerator(req)
      : req.actor?.id
        ? `u:${req.actor.id}`
        : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const key = `${options.bucket}:${rawKey}`;

    if (store.size >= maxEntries && !store.has(key)) {
      // Evict oldest key to keep memory bounded
      const firstKey = store.keys().next().value;
      if (firstKey) store.delete(firstKey);
    }

    const bucket = store.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return next(
        new TooManyRequestsAppError(
          'RATE_LIMIT_EXCEEDED',
          options.message ??
            `Bạn đã gửi quá nhiều yêu cầu, vui lòng thử lại sau ${retryAfterSeconds} giây.`,
          { retryAfterSeconds },
        ),
      );
    }

    bucket.timestamps.push(now);
    store.set(key, bucket);
    return next();
  };
}
