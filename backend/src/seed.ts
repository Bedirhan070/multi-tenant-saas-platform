import mongoose from 'mongoose';
import { createClient } from 'redis';
import { Client, types } from 'cassandra-driver';
import Tenant from './models/Tenant';
import ApiKey from './models/ApiKey';
import { hashApiKey } from './utils/crypto';
import dotenv from 'dotenv';

dotenv.config();

async function seed() {
  console.log('🌱 Seeding database with production-grade volume...');

  try {
    // 1. Connect
    await mongoose.connect(process.env.MONGO_URL || 'mongodb://localhost:27017/saas_platform');
    const redis = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
    await redis.connect();
    const scylla = new Client({
      contactPoints: [process.env.SCYLLA_HOST || 'localhost'],
      localDataCenter: 'datacenter1',
      keyspace: 'metrics'
    });
    await scylla.connect();

    // 2. Clear Existing
    await Tenant.deleteMany({});
    await ApiKey.deleteMany({});
    await redis.flushAll();

    const plans = ['free', 'pro', 'enterprise'];
    const names = ['ACME', 'Globex', 'Soylent', 'Initech', 'Umbrella', 'Hooli', 'Pied Piper', 'Stark', 'Wayne', 'Cyberdyne', 'Oscorp', 'Tyrell', 'Vandelay', 'Bluth', 'Prestige', 'Dunder Mifflin', 'Aperture', 'Black Mesa', 'Weyland', 'Yutani'];

    for (let i = 0; i < 20; i++) {
      const plan = plans[i % 3];
      const tenant_id = `TEN-${(i + 1).toString().padStart(3, '0')}`;
      const name = `${names[i]} ${i > 10 ? 'Systems' : 'Corp'}`;
      
      const limits = {
        max_users: plan === 'enterprise' ? 1000 : (plan === 'pro' ? 100 : 5),
        daily_api_calls: plan === 'enterprise' ? 1000000 : (plan === 'pro' ? 50000 : 1000),
        storage_gb: plan === 'enterprise' ? 500 : (plan === 'pro' ? 50 : 1),
        rate_per_minute: plan === 'enterprise' ? 10000 : (plan === 'pro' ? 1000 : 60)
      };

      const tenant = new Tenant({
        tenant_id,
        name,
        slug: name.toLowerCase().replace(/ /g, '-'),
        plan,
        limits,
        status: i === 19 ? 'suspended' : 'active', // One suspended for testing
        isolation_mode: plan === 'enterprise' ? 'dedicated_db' : 'shared',
        dedicated_db_name: plan === 'enterprise' ? `db_tenant_${tenant_id.toLowerCase()}` : null
      });

      await tenant.save();

      // Create 2 keys for each tenant
      for (let k = 1; k <= 2; k++) {
        const rawKey = `sk_test_${tenant_id.toLowerCase()}_key${k}`;
        const hashedKey = hashApiKey(rawKey);
        
        const apiKey = new ApiKey({
          key_id: `KEY-${tenant_id}-${k}`,
          tenant_id: tenant_id,
          key_hash: hashedKey,
          key_prefix: rawKey.substring(0, 10),
          name: k === 1 ? 'Production Key' : 'Development Key',
          scopes: ['read', 'write'],
          status: 'active'
        });
        await apiKey.save();
      }

      // 5. Insert Metrics into ScyllaDB (Last 7 days)
      const now = new Date();
      for (let d = 0; d < 7; d++) {
        const date = new Date();
        date.setDate(now.getDate() - d);
        const dayStr = date.toISOString().split('T')[0];
        const yearMonth = dayStr.substring(0, 7);
        
        const calls = Math.floor(Math.random() * (plan === 'enterprise' ? 50000 : 2000)) + 50;
        const errors = Math.floor(calls * 0.05);

        await scylla.execute('UPDATE tenant_daily_counters SET api_calls = api_calls + ?, error_count = error_count + ? WHERE tenant_id = ? AND day = ?', [calls, errors, tenant_id, dayStr], { prepare: true });
        await scylla.execute('UPDATE tenant_monthly_totals SET api_calls = api_calls + ? WHERE tenant_id = ? AND year_month = ?', [calls, tenant_id, yearMonth], { prepare: true });
      }

      console.log(`✅ Seeded ${name} (${plan})`);
    }

    // Special keys for documentation test
    const specialKeys = [
      { k: 'sk_test_ten-free_12345', t: 'TEN-001' },
      { k: 'sk_test_ten-pro_12345', t: 'TEN-002' },
      { k: 'sk_test_ten-ent_12345', t: 'TEN-003' }
    ];
    for (const sk of specialKeys) {
      await ApiKey.findOneAndUpdate({ key_hash: hashApiKey(sk.k) }, { key_hash: hashApiKey(sk.k) }, { upsert: true });
      // Actually let's just make sure they exist for the UI test
      const apiKey = new ApiKey({
        key_id: `KEY-SPEC-${sk.t}`,
        tenant_id: sk.t,
        key_hash: hashApiKey(sk.k),
        key_prefix: sk.k.substring(0, 10),
        name: 'UI Test Key',
        scopes: ['read', 'write'],
        status: 'active'
      });
      await apiKey.save().catch(() => {});
    }

    console.log('✨ Seeding completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  }
}

seed();
