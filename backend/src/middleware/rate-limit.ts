import { Response, NextFunction } from 'express';
import { redisClient } from '../config/db';
import { TenantRequest } from './tenant';

export const rateLimitMiddleware = async (req: TenantRequest, res: Response, next: NextFunction) => {
  if (!req.tenant) return next();

  const { tenant_id, plan, limits } = req.tenant;
  const now = Date.now();
  const windowMs = 60000; // 1 minute window
  const limit = limits.rate_per_minute || 60;
  
  const key = `rate:tenant:${tenant_id}:min`;

  try {
    // Lua script for atomic sliding window rate limiting
    const script = `
      local key = KEYS[1]
      local now = tonumber(ARGV[1])
      local window = tonumber(ARGV[2])
      local limit = tonumber(ARGV[3])
      
      -- Remove old entries
      redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
      
      -- Count entries in current window
      local count = redis.call('ZCARD', key)
      
      if count < limit then
        -- Add current request
        redis.call('ZADD', key, now, now .. math.random())
        redis.call('PEXPIRE', key, window)
        return {1, limit - count - 1}
      else
        return {0, 0}
      end
    `;

    // Note: In real app, you'd pre-load this script for performance
    const result = await redisClient.eval(script, {
      keys: [key],
      arguments: [now.toString(), windowMs.toString(), limit.toString()]
    }) as [number, number];

    const [allowed, remaining] = result;

    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', remaining);

    if (allowed === 0) {
      res.setHeader('Retry-After', 60);
      return res.status(429).json({
        error: 'Too Many Requests',
        message: `Rate limit exceeded for plan: ${plan}. Limit is ${limit} req/min.`
      });
    }

    next();
  } catch (error) {
    console.error('Rate Limit Error:', error);
    next(); // Fail open for rate limiting in case of Redis issues? Or fail closed? 
    // Usually SaaS fail closed for security, but availability might be preferred.
  }
};
