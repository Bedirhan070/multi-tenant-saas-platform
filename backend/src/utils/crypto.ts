import crypto from 'crypto';

export const hashApiKey = (key: string): string => {
  return crypto.createHash('sha256').update(key).digest('hex');
};

export const generateApiKey = (): { key: string; hash: string; prefix: string } => {
  const key = `sk_live_${crypto.randomBytes(24).toString('hex')}`;
  const hash = hashApiKey(key);
  const prefix = key.substring(0, 10);
  return { key, hash, prefix };
};
