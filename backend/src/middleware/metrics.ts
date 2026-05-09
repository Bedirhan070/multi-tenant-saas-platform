import { Response, NextFunction } from 'express';
import { scyllaClient } from '../config/db';
import { TenantRequest } from './tenant';
import { types } from 'cassandra-driver';

// BATCHING LOGIC
const METRIC_BUFFER: any[] = [];
const BATCH_SIZE = 100;
const FLUSH_INTERVAL = 1000; // 1 second

export const metricsMiddleware = (req: TenantRequest, res: Response, next: NextFunction) => {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    const statusCode = res.statusCode;
    const tid = (req as any).tenant_id || (res.req as any).tenant_id;
    
    if (tid) {
      queueMetric(req, duration, statusCode);
    }
  });

  next();
};

function queueMetric(req: TenantRequest, duration: number, statusCode: number) {
  const tenant_id = req.tenant_id!;
  const day = new Date().toISOString().split('T')[0];
  const yearMonth = day.substring(0, 7);
  const eventTime = new Date();
  const eventId = types.TimeUuid.fromDate(eventTime);

  const metric = {
    tenant_id,
    day,
    yearMonth,
    eventTime,
    eventId,
    path: req.path,
    method: req.method,
    statusCode,
    duration
  };

  METRIC_BUFFER.push(metric);

  if (METRIC_BUFFER.length >= BATCH_SIZE) {
    flushMetrics();
  }
}

// Flush timer
setInterval(flushMetrics, FLUSH_INTERVAL);

async function flushMetrics() {
  if (METRIC_BUFFER.length === 0) return;

  const batch = METRIC_BUFFER.splice(0, METRIC_BUFFER.length);
  console.log(`📦 [METRICS] Flushing batch of ${batch.length} events to ScyllaDB...`);

  try {
    const queries = batch.flatMap(m => {
      // 1. Raw event
      const q1 = {
        query: 'INSERT INTO api_events (tenant_id, day, event_time, event_id, endpoint, method, status_code, response_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        params: [m.tenant_id, m.day, m.eventTime, m.eventId, m.path, m.method, m.statusCode, m.duration]
      };

      // 2. Daily counters
      let dailyQ = 'UPDATE tenant_daily_counters SET api_calls = api_calls + 1';
      if (m.statusCode >= 400) dailyQ += ', error_count = error_count + 1';
      dailyQ += ' WHERE tenant_id = ? AND day = ?';
      const q2 = { query: dailyQ, params: [m.tenant_id, m.day] };

      // 3. Monthly totals
      const q3 = {
        query: 'UPDATE tenant_monthly_totals SET api_calls = api_calls + 1 WHERE tenant_id = ? AND year_month = ?',
        params: [m.tenant_id, m.yearMonth]
      };

      return [q1, q2, q3];
    });

    // ScyllaDB Batch execution
    await scyllaClient.batch(queries, { prepare: true });
    console.log(`✅ [METRICS] Batch flushed successfully (${batch.length} events)`);
  } catch (error) {
    console.error('❌ [METRICS] Batch flush failed:', error);
    // In real production, you might want to re-queue these or log to disk
  }
}
