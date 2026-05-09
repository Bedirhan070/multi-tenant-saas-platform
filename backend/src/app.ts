import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { connectMongoDB, connectRedis, connectScylla } from './config/db';
import adminRoutes from './routes/admin';
import apiV1Routes from './routes/api-v1';
import { tenantMiddleware } from './middleware/tenant';
import { rateLimitMiddleware } from './middleware/rate-limit';
import { metricsMiddleware } from './middleware/metrics';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Connect to Databases
connectMongoDB();
connectRedis();
connectScylla();

// Standard Middlewares
app.use(metricsMiddleware as any);
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());

// Health Check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date(),
    uptime: process.uptime()
  });
});

// Admin Routes (Platform Management)
app.use('/admin', adminRoutes);

// Tenant API Routes (V1)
// Protected by Tenant Isolation and Rate Limiting
app.use('/api/v1', 
  tenantMiddleware, 
  rateLimitMiddleware, 
  apiV1Routes
);

// 404 Handler for API
app.use(['/api', '/admin'], (req, res) => {
  res.status(404).json({ 
    error: 'Not Found', 
    message: `The path ${req.path} does not exist. Did you mean /api/v1/contacts?`,
    suggestion: 'Check the URL path and version prefix.'
  });
});

// Generic 404 for other routes
app.use((req, res) => {
  res.status(404).send('Not Found');
});

// Error Handling
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('SERVER ERROR:', err.stack);
  res.status(err.status || 500).json({ 
    error: 'Internal Server Error',
    message: err.message || 'Something went wrong!'
  });
});

app.listen(PORT, () => {
  console.log(`🚀 SaaS Platform Backend running on http://localhost:${PORT}`);
});
