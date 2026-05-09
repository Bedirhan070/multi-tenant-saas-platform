import mongoose, { Schema, Document } from 'mongoose';

export interface IApiKey extends Document {
  key_id: string;
  tenant_id: string;
  key_hash: string;
  key_prefix: string;
  name: string;
  scopes: string[];
  last_used_at: Date | null;
  ip_whitelist: string[];
  status: 'active' | 'revoked' | 'rotated';
  created_at: Date;
  expires_at: Date | null;
  rotated_from: string | null;
}

const ApiKeySchema: Schema = new Schema({
  key_id: { type: String, required: true, unique: true },
  tenant_id: { type: String, required: true },
  key_hash: { type: String, required: true, unique: true },
  key_prefix: { type: String, required: true },
  name: { type: String, required: true },
  scopes: { type: [String], default: ['read'] },
  last_used_at: { type: Date, default: null },
  ip_whitelist: { type: [String], default: [] },
  status: { type: String, enum: ['active', 'revoked', 'rotated'], default: 'active' },
  created_at: { type: Date, default: Date.now },
  expires_at: { type: Date, default: null },
  rotated_from: { type: String, default: null }
});

export default mongoose.model<IApiKey>('ApiKey', ApiKeySchema);
