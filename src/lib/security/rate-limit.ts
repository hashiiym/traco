interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export class RateLimitExceededError extends Error {
  constructor(message = "Too many requests. Please wait a moment and try again.") {
    super(message);
    this.name = "RateLimitExceededError";
  }
}

export function checkRateLimit(
  key: string,
  maxRequests = 120,
  windowMs = 60_000
): void {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (existing.count >= maxRequests) {
    throw new RateLimitExceededError();
  }
  existing.count += 1;
}
