import mongoose from 'mongoose';
import { Client } from 'cassandra-driver';
import nodeCron from 'node-cron';
import dotenv from 'dotenv';

dotenv.config();

// Re-using same logic or simplified models
const InvoiceSchema = new mongoose.Schema({
  invoice_id: String,
  tenant_id: String,
  period: { year: Number, month: Number },
  usage: {
    api_calls: Number,
    storage_gb: Number
  },
  total_kurus: Number,
  status: { type: String, enum: ['pending', 'paid'], default: 'pending' },
  issued_at: { type: Date, default: Date.now }
});

const Invoice = mongoose.model('Invoice', InvoiceSchema);
const Tenant = mongoose.model('Tenant', new mongoose.Schema({ tenant_id: String, plan: String, limits: Object }));

const scylla = new Client({
  contactPoints: [process.env.SCYLLA_HOST || 'localhost'],
  localDataCenter: 'datacenter1',
  keyspace: 'metrics'
});

async function runBilling() {
  console.log('⏳ Running Monthly Billing Job...');
  
  try {
    await mongoose.connect(process.env.MONGO_URL || 'mongodb://localhost:27017/saas_platform');
    await scylla.connect();

    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // 1. Fetch monthly totals from ScyllaDB
    const query = 'SELECT * FROM tenant_monthly_totals WHERE year_month = ? ALLOW FILTERING';
    const result = await scylla.execute(query, [yearMonth], { prepare: true });

    for (const row of result.rows) {
      const { tenant_id, api_calls } = row;
      
      // 2. Calculate Cost (Mock logic)
      // Base Pro: 250 TL, Overage: 0.05 TL per call
      const basePrice = 25000; // 250 TL in kurus
      const calls = Number(api_calls);
      const overage = Math.max(0, calls - 10000) * 5; // 5 kurus per call over 10k
      
      const total = basePrice + overage;

      // 3. Create Invoice
      const invoice = new Invoice({
        invoice_id: `INV-${Date.now()}-${tenant_id}`,
        tenant_id,
        period: { year: now.getFullYear(), month: now.getMonth() + 1 },
        usage: { api_calls: calls },
        total_kurus: total,
        status: 'pending'
      });

      await invoice.save();
      console.log(`✅ Generated invoice for ${tenant_id}: ${total/100} TL`);
    }

  } catch (error) {
    console.error('❌ Billing Job Error:', error);
  }
}

// Run every minute for demo purposes
nodeCron.schedule('* * * * *', runBilling);

console.log('🚀 Billing Worker started and scheduled.');
