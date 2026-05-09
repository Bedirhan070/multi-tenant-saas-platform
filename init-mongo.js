db = db.getSiblingDB('saas_platform');

// Tenants collection
db.createCollection('tenants');
db.tenants.createIndex({ tenant_id: 1 }, { unique: true });
db.tenants.createIndex({ slug: 1 }, { unique: true });
db.tenants.createIndex({ status: 1, plan: 1 });

// API Keys collection
db.createCollection('api_keys');
db.api_keys.createIndex({ key_hash: 1 }, { unique: true });
db.api_keys.createIndex({ tenant_id: 1 });

// Shared contacts collection (example tenant data)
db.createCollection('contacts');
db.contacts.createIndex({ tenant_id: 1, contact_id: 1 }, { unique: true });
db.contacts.createIndex({ tenant_id: 1, email: 1 });

// Invoices collection
db.createCollection('invoices');
db.invoices.createIndex({ tenant_id: 1, 'period.year': 1, 'period.month': 1 });

print('MongoDB initialization completed.');
