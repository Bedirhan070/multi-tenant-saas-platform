import { Request, Response, NextFunction } from 'express';
import { redisClient } from '../config/db';
import ApiKey from '../models/ApiKey';
import Tenant from '../models/Tenant';
import { hashApiKey } from '../utils/crypto';

export interface TenantRequest extends Request {
  tenant?: any;
  tenant_id?: string;
  api_key_id?: string;
  scopes?: string[];
}

export const tenantMiddleware = async (req: TenantRequest, res: Response, next: NextFunction) => {
  let apiKey = req.header('X-API-Key');

  // Also support Authorization: Bearer <key>
  const authHeader = req.header('Authorization');
  if (!apiKey && authHeader && authHeader.startsWith('Bearer ')) {
    apiKey = authHeader.split(' ')[1];
  }

  if (!apiKey) {
    return res.status(401).json({ error: 'Missing API Key. Please provide X-API-Key or Authorization: Bearer <key> header.' });
  }

  try {
    const hashedKey = hashApiKey(apiKey);
    
    // 1. Check Redis Blacklist (for immediate revocation)
    const isBlacklisted = await redisClient.sIsMember('blacklist:api_keys', hashedKey);
    if (isBlacklisted) {
      // If blacklisted, remove from cache too just in case
      await redisClient.del(`api_key:${hashedKey}`);
      return res.status(401).json({ error: 'API Key has been revoked' });
    }

    // 2. Check Redis Cache for Key -> Tenant mapping
    const cachedData = await redisClient.get(`api_key:${hashedKey}`);
    let tenantInfo;

    if (cachedData) {
      tenantInfo = JSON.parse(cachedData);
    } else {
      // 3. Check MongoDB
      const keyDoc = await ApiKey.findOne({ key_hash: hashedKey, status: 'active' });
      if (!keyDoc) {
        // If not active in DB, add to blacklist to prevent further DB hits
        await redisClient.sAdd('blacklist:api_keys', hashedKey);
        return res.status(401).json({ error: 'Invalid or revoked API Key' });
      }

      const tenantDoc = await Tenant.findOne({ tenant_id: keyDoc.tenant_id });
      if (!tenantDoc) {
        return res.status(404).json({ error: 'Tenant not found' });
      }

      tenantInfo = {
        tenant_id: tenantDoc.tenant_id,
        name: tenantDoc.name,
        plan: tenantDoc.plan,
        status: tenantDoc.status,
        limits: tenantDoc.limits,
        api_key_id: keyDoc.key_id,
        key_hash: hashedKey, // Store hash to allow cache invalidation
        scopes: keyDoc.scopes,
        ip_whitelist: keyDoc.ip_whitelist, // Added for IP check
        isolation_mode: tenantDoc.isolation_mode,
        dedicated_db_name: tenantDoc.dedicated_db_name
      };

      // Cache for 5 minutes
      await redisClient.setEx(`api_key:${hashedKey}`, 300, JSON.stringify(tenantInfo));
    }

    // 4. Check IP Whitelist
    if (tenantInfo.ip_whitelist && tenantInfo.ip_whitelist.length > 0) {
      const clientIp = req.ip || req.socket.remoteAddress || '';
      // Support basic exact match or wildcard * (for demo)
      const isAllowed = tenantInfo.ip_whitelist.some((ip: string) => 
        ip === '*' || ip === clientIp || clientIp.includes(ip)
      );
      
      if (!isAllowed) {
        console.warn(`🚫 IP Blocked: ${clientIp} for tenant ${tenantInfo.tenant_id}`);
        return res.status(403).json({ error: 'Access denied: IP address not in whitelist' });
      }
    }

    // 5. Attach to request
    req.tenant = tenantInfo;
    req.tenant_id = tenantInfo.tenant_id;
    req.api_key_id = tenantInfo.api_key_id;
    req.scopes = tenantInfo.scopes;

    // 5. Check Tenant Status (always check, even if cached)
    if (tenantInfo.status === 'suspended') {
      return res.status(403).json({ error: 'Tenant account is suspended' });
    }

    next();
  } catch (error) {
    console.error('Tenant Middleware Error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};
