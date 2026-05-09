import express from 'express';
import mongoose from 'mongoose';
import { TenantRequest } from '../middleware/tenant';
import { getTenantConnection } from '../config/db';

const router = express.Router();

// Shared Schema Definition
const ContactSchema = new mongoose.Schema({
  tenant_id: { type: String, required: true },
  contact_id: { type: String, required: true },
  name: { type: String, required: true },
  email: { type: String, required: true },
  created_at: { type: Date, default: Date.now }
});

// Helper to get model bound to the correct connection
const getContactModel = (req: TenantRequest) => {
  const conn = getTenantConnection(req.tenant.isolation_mode, req.tenant.dedicated_db_name);
  return conn.models.Contact || conn.model('Contact', ContactSchema);
};

// GET /api/v1/contacts
router.get('/contacts', async (req: TenantRequest, res) => {
  try {
    const tenant_id = req.tenant_id;
    const Contact = getContactModel(req);
    
    // ISOLATION: 
    // 1. If Dedicated DB: conn is already isolated, but we still filter by tenant_id for consistency
    // 2. If Shared DB: tenant_id filter is the primary isolation mechanism
    const contacts = await Contact.find({ tenant_id });
    
    res.json(contacts);
  } catch (error) {
    res.status(500).json({ error: (error as any).message });
  }
});

// POST /api/v1/contacts
router.post('/contacts', async (req: TenantRequest, res) => {
  try {
    const tenant_id = req.tenant_id;
    const { name, email } = req.body;
    const Contact = getContactModel(req);
    
    const contact_id = `CON-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    const contact = new Contact({
      tenant_id,
      contact_id,
      name,
      email
    });

    await contact.save();
    res.status(201).json(contact);
  } catch (error) {
    res.status(400).json({ error: (error as any).message });
  }
});

export default router;
