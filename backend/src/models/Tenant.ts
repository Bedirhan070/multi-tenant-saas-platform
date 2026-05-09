import mongoose, { Schema, Document } from 'mongoose';

export interface ITenant extends Document {
  tenant_id: string;
  name: string;
  slug: string;
  plan: 'free' | 'pro' | 'enterprise';
  plan_activated_at: Date;
  isolation_mode: 'shared' | 'dedicated_db';
  dedicated_db_name: string | null;
  limits: {
    max_users: number;
    daily_api_calls: number;
    storage_gb: number;
    rate_per_minute: number;
  };
  usage_current_month: {
    api_calls: number;
    storage_mb: number;
    bandwidth_mb: number;
  };
  contact: {
    name: string;
    email_hash: string;
    phone_hash: string;
  };
  billing: {
    vkn: string;
    iban_encrypted: string;
    billing_email: string;
    next_invoice_at: Date;
  };
  status: 'active' | 'suspended' | 'cancelled' | 'trial';
  created_at: Date;
  country: string;
  data_residency: string;
}

const TenantSchema: Schema = new Schema({
  tenant_id: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  plan: { type: String, enum: ['free', 'pro', 'enterprise'], default: 'free' },
  plan_activated_at: { type: Date, default: Date.now },
  isolation_mode: { type: String, enum: ['shared', 'dedicated_db'], default: 'shared' },
  dedicated_db_name: { type: String, default: null },
  limits: {
    max_users: { type: Number, default: 5 },
    daily_api_calls: { type: Number, default: 1000 },
    storage_gb: { type: Number, default: 1 },
    rate_per_minute: { type: Number, default: 60 }
  },
  usage_current_month: {
    api_calls: { type: Number, default: 0 },
    storage_mb: { type: Number, default: 0 },
    bandwidth_mb: { type: Number, default: 0 }
  },
  contact: {
    name: String,
    email_hash: String,
    phone_hash: String
  },
  billing: {
    vkn: String,
    iban_encrypted: String,
    billing_email: String,
    next_invoice_at: Date
  },
  status: { type: String, enum: ['active', 'suspended', 'cancelled', 'trial'], default: 'active' },
  created_at: { type: Date, default: Date.now },
  country: { type: String, default: 'TR' },
  data_residency: { type: String, default: 'tr-west' }
});

export default mongoose.model<ITenant>('Tenant', TenantSchema);
