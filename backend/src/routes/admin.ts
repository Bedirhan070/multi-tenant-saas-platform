import express from 'express';
import mongoose from 'mongoose';
import Tenant from '../models/Tenant';
import ApiKey from '../models/ApiKey';
import { generateApiKey, hashApiKey } from '../utils/crypto';
import { scyllaClient, redisClient } from '../config/db';

import { platformAdminAuth } from '../middleware/auth';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret';

// LOGIN (For production-ready auth)
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  
  // For demo, we use hardcoded credentials or check env
  if (username === 'admin' && (password === 'admin123' || password === process.env.PLATFORM_ADMIN_TOKEN)) {
    const token = jwt.sign({ id: 'admin', role: 'platform_admin' }, JWT_SECRET, { expiresIn: '1d' });
    return res.json({ token, message: 'Logged in successfully' });
  }
  
  res.status(401).json({ error: 'Invalid credentials' });
});

// Invoice Model Definition (Defined here for simplicity, ideally in a separate file)
const InvoiceSchema = new mongoose.Schema({
  invoice_id: String,
  tenant_id: String,
  period: { year: Number, month: Number },
  usage: { api_calls: Number, storage_gb: Number, bandwidth_gb: Number },
  line_items: [{ description: String, amount_kurus: Number }],
  subtotal_kurus: Number,
  vat_kurus: Number,
  total_kurus: Number,
  status: { type: String, default: 'pending' },
  issued_at: { type: Date, default: Date.now },
  due_at: Date
}, { strict: false });

const Invoice = mongoose.models.Invoice || mongoose.model('Invoice', InvoiceSchema);

// ===== TENANT MANAGEMENT =====

// Create Tenant
router.post('/tenants', platformAdminAuth, async (req, res) => {
  try {
    const { name, slug, plan, contact, billing } = req.body;
    
    const tenant_id = `TEN-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    
    const limits = {
      max_users: plan === 'enterprise' ? 1000 : (plan === 'pro' ? 100 : 5),
      daily_api_calls: plan === 'enterprise' ? 1000000 : (plan === 'pro' ? 50000 : 1000),
      storage_gb: plan === 'enterprise' ? 500 : (plan === 'pro' ? 50 : 1),
      rate_per_minute: plan === 'enterprise' ? 10000 : (plan === 'pro' ? 1000 : 60)
    };

    const tenant = new Tenant({
      tenant_id,
      name,
      slug,
      plan,
      limits,
      contact,
      billing,
      status: 'active',
      isolation_mode: plan === 'enterprise' ? 'dedicated_db' : 'shared',
      dedicated_db_name: plan === 'enterprise' ? `db_tenant_${tenant_id.toLowerCase()}` : null
    });

    await tenant.save();
    res.status(201).json(tenant);
  } catch (error) {
    res.status(400).json({ error: (error as any).message });
  }
});

// Get All Tenants
router.get('/tenants', platformAdminAuth, async (req, res) => {
  try {
    const tenants = await Tenant.find({});
    const enrichedTenants = await Promise.all(tenants.map(async (t) => {
      const activeKeys = await ApiKey.countDocuments({ tenant_id: t.tenant_id, status: 'active' });
      const totalKeys = await ApiKey.countDocuments({ tenant_id: t.tenant_id });
      return { 
        ...t.toObject(), 
        key_stats: { active: activeKeys, total: totalKeys } 
      };
    }));
    res.json(enrichedTenants);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Get Single Tenant
router.get('/tenants/:id', platformAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findOne({ tenant_id: req.params.id });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    res.json(tenant);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Upgrade/Downgrade Tenant Plan
router.post('/tenants/:id/upgrade', platformAdminAuth, async (req, res) => {
  try {
    const { plan } = req.body;
    const tenant = await Tenant.findOne({ tenant_id: req.params.id });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

    const limits = {
      max_users: plan === 'enterprise' ? 1000 : (plan === 'pro' ? 100 : 5),
      daily_api_calls: plan === 'enterprise' ? 1000000 : (plan === 'pro' ? 50000 : 1000),
      storage_gb: plan === 'enterprise' ? 500 : (plan === 'pro' ? 50 : 1),
      rate_per_minute: plan === 'enterprise' ? 10000 : (plan === 'pro' ? 1000 : 60)
    };

    tenant.plan = plan;
    tenant.limits = limits;
    tenant.plan_activated_at = new Date();
    if (plan === 'enterprise') {
      tenant.isolation_mode = 'dedicated_db';
      tenant.dedicated_db_name = `db_tenant_${tenant.tenant_id.toLowerCase()}`;
    }
    await tenant.save();

    // Invalidate Redis cache for all keys of this tenant
    const keys = await ApiKey.find({ tenant_id: tenant.tenant_id });
    for (const k of keys) {
      await redisClient.del(`api_key:${k.key_hash}`);
    }

    res.json({ message: `Plan upgraded to ${plan}`, tenant });
  } catch (error) {
    res.status(400).json({ error: (error as any).message });
  }
});

// Suspend Tenant
router.post('/tenants/:id/suspend', platformAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findOne({ tenant_id: req.params.id });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    tenant.status = 'suspended';
    await tenant.save();
    // Invalidate ALL cached API keys for this tenant
    const keys = await ApiKey.find({ tenant_id: req.params.id });
    for (const k of keys) {
      await redisClient.del(`api_key:${k.key_hash}`);
    }
    res.json({ message: 'Tenant suspended', tenant });
  } catch (error) {
    res.status(400).json({ error: (error as any).message });
  }
});

// Reactivate Tenant
router.post('/tenants/:id/reactivate', platformAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findOne({ tenant_id: req.params.id });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    tenant.status = 'active';
    await tenant.save();
    // Invalidate cache so next request gets fresh status
    const keys = await ApiKey.find({ tenant_id: req.params.id });
    for (const k of keys) {
      await redisClient.del(`api_key:${k.key_hash}`);
    }
    res.json({ message: 'Tenant reactivated', tenant });
  } catch (error) {
    res.status(400).json({ error: (error as any).message });
  }
});

// Soft Delete Tenant
router.post('/tenants/:id/delete', platformAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findOne({ tenant_id: req.params.id });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    tenant.status = 'cancelled';
    await tenant.save();
    res.json({ message: 'Tenant soft-deleted (30 day retain)', tenant });
  } catch (error) {
    res.status(400).json({ error: (error as any).message });
  }
});

// ===== API KEY MANAGEMENT =====

// Create API Key
router.post('/tenants/:id/keys', platformAdminAuth, async (req, res) => {
  try {
    const tenant_id = req.params.id;
    const { name, scopes } = req.body;

    const tenant = await Tenant.findOne({ tenant_id });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

    const { key, hash, prefix } = generateApiKey();
    const key_id = `KEY-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    const apiKey = new ApiKey({
      key_id,
      tenant_id,
      key_hash: hash,
      key_prefix: prefix,
      name,
      scopes: scopes || ['read', 'write']
    });

    await apiKey.save();

    res.status(201).json({
      key_id,
      tenant_id,
      name,
      plaintext_key: key,
      prefix
    });
  } catch (error) {
    res.status(400).json({ error: (error as any).message });
  }
});

// List API Keys for Tenant (masked)
router.get('/tenants/:id/keys', platformAdminAuth, async (req, res) => {
  try {
    const keys = await ApiKey.find({ tenant_id: req.params.id }).select('-key_hash');
    res.json(keys);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Revoke API Key
router.delete('/keys/:id', platformAdminAuth, async (req, res) => {
  try {
    const key = await ApiKey.findOne({ key_id: req.params.id });
    if (!key) return res.status(404).json({ error: 'Key not found' });
    key.status = 'revoked';
    await key.save();
    // Add to Redis blacklist
    await redisClient.sAdd('blacklist:api_keys', key.key_hash);
    res.json({ message: 'Key revoked' });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Rotate API Key
router.post('/keys/:id/rotate', platformAdminAuth, async (req, res) => {
  try {
    const oldKey = await ApiKey.findOne({ key_id: req.params.id });
    if (!oldKey) return res.status(404).json({ error: 'Key not found' });

    oldKey.status = 'rotated';
    oldKey.expires_at = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h overlap
    await oldKey.save();

    const { key, hash, prefix } = generateApiKey();
    const newKeyId = `KEY-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    const newApiKey = new ApiKey({
      key_id: newKeyId,
      tenant_id: oldKey.tenant_id,
      key_hash: hash,
      key_prefix: prefix,
      name: `${oldKey.name} (rotated)`,
      scopes: oldKey.scopes,
      rotated_from: oldKey.key_id
    });
    await newApiKey.save();

    res.json({
      message: 'Key rotated. Old key valid for 24h.',
      old_key_id: oldKey.key_id,
      new_key_id: newKeyId,
      plaintext_key: key,
      prefix
    });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// ===== GLOBAL STATS =====

router.get('/stats', platformAdminAuth, async (req, res) => {
  try {
    const tenantCount = await Tenant.countDocuments();
    const activeTenants = await Tenant.countDocuments({ status: 'active' });
    const keyCount = await ApiKey.countDocuments({ status: 'active' });

    let totalCalls = 0;
    let totalErrors = 0;
    try {
      const usageResult = await scyllaClient.execute(
        'SELECT tenant_id, year_month, api_calls FROM tenant_monthly_totals', [], { prepare: true }
      );
      for (const row of usageResult.rows) {
        totalCalls += Number(row.api_calls?.toString() || 0);
      }

      const errorResult = await scyllaClient.execute(
        'SELECT tenant_id, day, error_count FROM tenant_daily_counters', [], { prepare: true }
      );
      for (const row of errorResult.rows) {
        totalErrors += Number(row.error_count?.toString() || 0);
      }
    } catch (e) { /* ScyllaDB might not have data yet */ }

    // Revenue: Free=0, Pro=250 TL, Enterprise=1000 TL
    const proCount = await Tenant.countDocuments({ plan: 'pro', status: 'active' });
    const entCount = await Tenant.countDocuments({ plan: 'enterprise', status: 'active' });
    const revenueTL = (proCount * 250) + (entCount * 1000);

    res.json({
      totalTenants: tenantCount,
      activeTenants,
      totalKeys: keyCount,
      totalRequests: totalCalls,
      totalErrors: totalErrors,
      revenueTL,
      planDistribution: {
        free: await Tenant.countDocuments({ plan: 'free' }),
        pro: proCount,
        enterprise: entCount
      }
    });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// ===== METRICS =====

// Per-tenant usage
router.get('/tenants/:id/usage', platformAdminAuth, async (req, res) => {
  try {
    const tenant_id = req.params.id;
    const dailyResult = await scyllaClient.execute(
      'SELECT * FROM tenant_daily_counters WHERE tenant_id = ?',
      [tenant_id], { prepare: true }
    );
    const monthlyResult = await scyllaClient.execute(
      'SELECT * FROM tenant_monthly_totals WHERE tenant_id = ?',
      [tenant_id], { prepare: true }
    );
    res.json({
      daily: dailyResult.rows,
      monthly: monthlyResult.rows
    });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Global metrics for all tenants
router.get('/metrics/global', platformAdminAuth, async (req, res) => {
  try {
    let dailyRows: any[] = [];
    let monthlyRows: any[] = [];
    
    try {
      const dailyResult = await scyllaClient.execute('SELECT * FROM tenant_daily_counters', [], { prepare: true });
      dailyRows = dailyResult.rows;
    } catch (e) { console.warn('Daily metrics fetch failed:', e); }

    try {
      const monthlyResult = await scyllaClient.execute('SELECT * FROM tenant_monthly_totals', [], { prepare: true });
      monthlyRows = monthlyResult.rows;
    } catch (e) { console.warn('Monthly metrics fetch failed:', e); }

    // Aggregate daily totals across ALL tenants (for traffic chart)
    const dailyTotals: Record<string, { day: string; api_calls: number; error_count: number }> = {};
    const perTenantDaily: any[] = [];
    
    for (const row of dailyRows) {
      const day = row.day;
      const calls = Number(row.api_calls?.toString() || 0);
      const errors = Number(row.error_count?.toString() || 0);
      
      perTenantDaily.push({
        tenant_id: row.tenant_id,
        day,
        api_calls: Number(row.api_calls?.toString() || 0),
        error_count: Number(row.error_count?.toString() || 0)
      });

      if (!dailyTotals[day]) {
        dailyTotals[day] = { day, api_calls: 0, error_count: 0 };
      }
      dailyTotals[day].api_calls += calls;
      dailyTotals[day].error_count += errors;
    }

    // Per-tenant monthly breakdown
    const perTenantMonthly: any[] = [];
    for (const row of monthlyRows) {
      perTenantMonthly.push({
        tenant_id: row.tenant_id,
        year_month: row.year_month,
        api_calls: Number(row.api_calls?.toString() || 0),
        storage_mb: Number(row.storage_mb?.toString() || 0),
        bandwidth_mb: Number(row.bandwidth_mb?.toString() || 0)
      });
    }

    // Sort daily totals by date
    const sortedDailyTotals = Object.values(dailyTotals).sort((a, b) => a.day.localeCompare(b.day));
    console.log('📈 Sending Daily Totals:', JSON.stringify(sortedDailyTotals));

    res.json({
      dailyTotals: sortedDailyTotals,
      daily: perTenantDaily,
      monthly: perTenantMonthly
    });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Real-time metrics - reads from counters for today + live stats
router.get('/metrics/realtime', platformAdminAuth, async (req, res) => {
  try {
    const day = new Date().toISOString().split('T')[0];

    // Get daily counters per tenant
    const daily = await scyllaClient.execute(
      'SELECT tenant_id, api_calls, error_count FROM tenant_daily_counters WHERE day = ? ALLOW FILTERING',
      [day], { prepare: true }
    ).catch(() => ({ rows: [] }));

    // Sum up totals
    let totalCalls = 0;
    let totalErrors = 0;
    const perTenant: any[] = [];

    for (const row of (daily as any).rows) {
      const calls = Number(row.api_calls?.toString() || 0);
      const errors = Number(row.error_count?.toString() || 0);
      totalCalls += calls;
      totalErrors += errors;
      perTenant.push({ tenant_id: row.tenant_id, api_calls: calls, error_count: errors });
    }

    // Return current snapshot
    res.json({
      day,
      totalCalls,
      totalErrors,
      perTenant,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// ===== BILLING =====

// Run billing (generate invoices)
router.post('/billing/run', platformAdminAuth, async (req, res) => {
  try {
    const tenants = await Tenant.find({ status: 'active' });
    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let count = 0;

    for (const tenant of tenants) {
      let apiCalls = 0;
      try {
        const usage = await scyllaClient.execute(
          'SELECT api_calls FROM tenant_monthly_totals WHERE tenant_id = ? AND year_month = ?',
          [tenant.tenant_id, yearMonth], { prepare: true }
        );
        if (usage.first()) apiCalls = Number(usage.first().api_calls?.toString() || 0);
      } catch (e) {}

      // Pricing Logic (in Kurus: 100 Kurus = 1 TL)
      const planPrices: any = { free: 0, pro: 25000, enterprise: 100000 }; // 0, 250 TL, 1000 TL
      const basePrice = planPrices[tenant.plan] || 0;
      const overageLimit: any = { free: 1000, pro: 50000, enterprise: 1000000 };
      const overageCalls = Math.max(0, apiCalls - (overageLimit[tenant.plan] || 0));
      const overageAmount = overageCalls * 100; // 1 TL per extra call

      const lineItems = [
        { description: `${tenant.plan.toUpperCase()} Plan — Aylık Sabit Ücret`, amount_kurus: basePrice }
      ];
      if (overageAmount > 0) {
        lineItems.push({ description: `Fazla Kullanım — ${overageCalls} API çağrı`, amount_kurus: overageAmount });
      }

      const subtotal = basePrice + overageAmount;
      const vat = Math.round(subtotal * 0.18);
      const total = subtotal + vat;

      // Upsert Invoice: Check if an invoice for this tenant and month already exists
      const period = { year: now.getFullYear(), month: now.getMonth() + 1 };
      let invoice = await Invoice.findOne({ tenant_id: tenant.tenant_id, 'period.year': period.year, 'period.month': period.month });

      if (invoice) {
        // Update existing invoice
        invoice.usage = { api_calls: apiCalls, storage_gb: 0, bandwidth_mb: 0 };
        invoice.line_items = lineItems;
        invoice.subtotal_kurus = subtotal;
        invoice.vat_kurus = vat;
        invoice.total_kurus = total;
        // Don't change invoice_id or issued_at
      } else {
        // Create new invoice
        invoice = new Invoice({
          invoice_id: `INV-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(count + 1).padStart(4, '0')}`,
          tenant_id: tenant.tenant_id,
          period: period,
          usage: { api_calls: apiCalls, storage_gb: 0, bandwidth_mb: 0 },
          line_items: lineItems,
          subtotal_kurus: subtotal,
          vat_kurus: vat,
          total_kurus: total,
          status: 'pending',
          issued_at: now,
          due_at: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
        });
      }

      await invoice.save();
      count++;
    }

    res.json({ message: `${count} invoice generated`, count });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Get contacts for a tenant (Admin View)
router.get('/tenants/:id/contacts', platformAdminAuth, async (req, res) => {
  try {
    const Contact = mongoose.models.Contact || mongoose.model('Contact', new mongoose.Schema({}, { strict: false }));
    const contacts = await Contact.find({ tenant_id: req.params.id });
    res.json(contacts);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Get invoices
router.get('/invoices', platformAdminAuth, async (req, res) => {
  try {
    const invoices = await Invoice.find({}).sort({ issued_at: -1 });
    res.json(invoices);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Mark invoice as paid
router.post('/invoices/:id/pay', platformAdminAuth, async (req, res) => {
  try {
    const query = mongoose.isValidObjectId(req.params.id) 
      ? { $or: [{ invoice_id: req.params.id }, { _id: req.params.id }] }
      : { invoice_id: req.params.id };

    const invoice = await Invoice.findOneAndUpdate(
      query, 
      { status: 'paid' }, 
      { new: true }
    );
    
    if (!invoice) return res.status(404).json({ error: `Invoice [${req.params.id}] not found` });
    res.json({ message: 'Invoice marked as paid', invoice });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Get invoices for a specific tenant
router.get('/tenants/:id/invoices', platformAdminAuth, async (req, res) => {
  try {
    const invoices = await Invoice.find({ tenant_id: req.params.id }).sort({ issued_at: -1 });
    res.json(invoices);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// ===== NOISY NEIGHBOR =====

router.get('/noisy-tenants', platformAdminAuth, async (req, res) => {
  try {
    // Check both daily and monthly counters
    const day = new Date().toISOString().split('T')[0];
    let dailyRows: any[] = [];
    let monthlyRows: any[] = [];
    
    try {
      const dailyResult = await scyllaClient.execute(
        'SELECT * FROM tenant_daily_counters', [], { prepare: true }
      );
      dailyRows = dailyResult.rows;
    } catch (e) {}
    
    try {
      const monthlyResult = await scyllaClient.execute(
        'SELECT * FROM tenant_monthly_totals', [], { prepare: true }
      );
      monthlyRows = monthlyResult.rows;
    } catch (e) {}

    // Merge data per tenant
    const tenantMap: Record<string, number> = {};
    for (const row of dailyRows) {
      const tid = row.tenant_id;
      tenantMap[tid] = (tenantMap[tid] || 0) + Number(row.api_calls?.toString() || 0);
    }
    for (const row of monthlyRows) {
      const tid = row.tenant_id;
      if (!tenantMap[tid]) tenantMap[tid] = Number(row.api_calls?.toString() || 0);
    }

    let totalCalls = 0;
    const tenantCalls: any[] = [];
    for (const [tid, calls] of Object.entries(tenantMap)) {
      totalCalls += calls;
      tenantCalls.push({ tenant_id: tid, api_calls: calls });
    }

    // Any tenant using >25% of total is noisy (lower threshold for demo)
    const noisyTenants = tenantCalls
      .map(t => ({
        ...t,
        share: totalCalls > 0 ? t.api_calls / totalCalls : 0,
        total_platform_calls: totalCalls,
        recommendation: (totalCalls > 0 && t.api_calls / totalCalls > 0.25) ? 'throttle_or_upgrade' : 'normal'
      }))
      .filter(t => t.share > 0.25)
      .sort((a, b) => b.share - a.share);

    res.json(noisyTenants);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// ===== BONUS A: TENANT DATA EXPORT (KVKK/GDPR) =====

router.post('/tenants/:id/export', platformAdminAuth, async (req, res) => {
  try {
    const tenant_id = req.params.id;
    const tenant = await Tenant.findOne({ tenant_id });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

    // Gather all data related to this tenant
    const Contact = mongoose.models.Contact || mongoose.model('Contact', new mongoose.Schema({}, { strict: false }));
    const contacts = await Contact.find({ tenant_id });
    const keys = await ApiKey.find({ tenant_id }).select('-key_hash');
    const invoices = await Invoice.find({ tenant_id });

    // ScyllaDB metrics (Last 30 days)
    const metricsResult = await scyllaClient.execute(
      'SELECT * FROM tenant_daily_counters WHERE tenant_id = ?',
      [tenant_id], { prepare: true }
    );

    const exportData = {
      metadata: {
        exported_at: new Date(),
        version: "1.0",
        tenant_id
      },
      tenant_profile: tenant,
      data: {
        contacts,
        api_keys: keys,
        invoices,
        usage_metrics: metricsResult.rows
      }
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=export_${tenant_id}.json`);
    res.json(exportData);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// ===== SECURITY: API Key Overview =====

router.get('/security/overview', platformAdminAuth, async (req, res) => {
  try {
    const totalKeys = await ApiKey.countDocuments();
    const activeKeys = await ApiKey.countDocuments({ status: 'active' });
    const revokedKeys = await ApiKey.countDocuments({ status: 'revoked' });
    const rotatedKeys = await ApiKey.countDocuments({ status: 'rotated' });

    // Get recent key activities
    const recentKeys = await ApiKey.find({})
      .sort({ created_at: -1 })
      .limit(10)
      .select('-key_hash');

    // Blacklisted keys count from Redis
    let blacklistCount = 0;
    try { blacklistCount = await redisClient.sCard('blacklist:api_keys'); } catch (e) {}

    res.json({
      totalKeys,
      activeKeys,
      revokedKeys,
      rotatedKeys,
      blacklistCount,
      recentKeys
    });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Revoke API Key
router.post('/keys/:id/revoke', platformAdminAuth, async (req, res) => {
  try {
    const key = await ApiKey.findOneAndUpdate({ key_id: req.params.id }, { status: 'revoked' }, { new: true });
    if (!key) return res.status(404).json({ error: 'Key not found' });
    
    // Add hashed key to Redis blacklist and remove from cache
    try { 
      await redisClient.sAdd('blacklist:api_keys', key.key_hash); 
      await redisClient.del(`api_key:${key.key_hash}`);
    } catch (e) {}
    
    res.json({ message: 'Key revoked', key });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// Activate API Key
router.post('/keys/:id/activate', platformAdminAuth, async (req, res) => {
  try {
    const key = await ApiKey.findOneAndUpdate({ key_id: req.params.id }, { status: 'active' }, { new: true });
    if (!key) return res.status(404).json({ error: 'Key not found' });
    
    // Remove hashed key from Redis blacklist and cache
    try { 
      await redisClient.sRem('blacklist:api_keys', key.key_hash); 
      await redisClient.del(`api_key:${key.key_hash}`);
    } catch (e) {}
    
    res.json({ message: 'Key activated', key });
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// ===== QUOTA USAGE (Live) =====

router.get('/quotas', platformAdminAuth, async (req, res) => {
  try {
    const tenants = await Tenant.find({ status: 'active' });
    const day = new Date().toISOString().split('T')[0];
    const yearMonth = day.substring(0, 7);
    const quotas: any[] = [];

    for (const tenant of tenants) {
      let dailyCalls = 0;
      let monthlyCalls = 0;

      try {
        const dailyResult = await scyllaClient.execute(
          'SELECT api_calls FROM tenant_daily_counters WHERE tenant_id = ? AND day = ?',
          [tenant.tenant_id, day], { prepare: true }
        );
        if (dailyResult.first()) dailyCalls = Number(dailyResult.first().api_calls?.toString() || 0);
      } catch (e) {}

      try {
        const monthlyResult = await scyllaClient.execute(
          'SELECT api_calls FROM tenant_monthly_totals WHERE tenant_id = ? AND year_month = ?',
          [tenant.tenant_id, yearMonth], { prepare: true }
        );
        if (monthlyResult.first()) monthlyCalls = Number(monthlyResult.first().api_calls?.toString() || 0);
      } catch (e) {}

      // Rate limit remaining from Redis
      let rateLimitRemaining = tenant.limits?.rate_per_minute || 60;
      try {
        const rlKey = `rate:tenant:${tenant.tenant_id}:min`;
        const currentCount = await redisClient.zCard(rlKey);
        rateLimitRemaining = Math.max(0, (tenant.limits?.rate_per_minute || 60) - currentCount);
      } catch (e) {}

      quotas.push({
        tenant_id: tenant.tenant_id,
        name: tenant.name,
        plan: tenant.plan,
        daily_calls: dailyCalls,
        daily_limit: tenant.limits?.daily_api_calls || 1000,
        monthly_calls: monthlyCalls,
        rate_per_minute: tenant.limits?.rate_per_minute || 60,
        rate_remaining: rateLimitRemaining
      });
    }

    res.json(quotas);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

export default router;
