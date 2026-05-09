CREATE KEYSPACE IF NOT EXISTS metrics
  WITH REPLICATION = {'class':'SimpleStrategy','replication_factor':1};

USE metrics;

-- Raw API call events
CREATE TABLE IF NOT EXISTS api_events (
  tenant_id text,
  day text,  -- "2026-04-15"
  event_time timestamp,
  event_id timeuuid,
  endpoint text,
  method text,
  status_code int,
  response_ms int,
  bytes_in int,
  bytes_out int,
  api_key_id text,
  user_id text,
  PRIMARY KEY ((tenant_id, day), event_time, event_id)
) WITH CLUSTERING ORDER BY (event_time DESC)
  AND default_time_to_live = 7776000;  -- 90 days

-- Per-tenant daily counters
CREATE TABLE IF NOT EXISTS tenant_daily_counters (
  tenant_id text,
  day text,
  api_calls counter,
  bytes_in counter,
  bytes_out counter,
  error_count counter,
  PRIMARY KEY (tenant_id, day)
);

-- Per-tenant monthly totals (for billing)
CREATE TABLE IF NOT EXISTS tenant_monthly_totals (
  tenant_id text,
  year_month text,  -- "2026-04"
  api_calls counter,
  storage_mb counter,
  bandwidth_mb counter,
  PRIMARY KEY (tenant_id, year_month)
);

-- Per-endpoint breakdown (analytics)
CREATE TABLE IF NOT EXISTS endpoint_daily_stats (
  tenant_id text,
  day text,
  endpoint text,
  call_count counter,
  error_count counter,
  PRIMARY KEY ((tenant_id, day), endpoint)
);
