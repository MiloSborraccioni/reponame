CREATE TABLE IF NOT EXISTS meridian_intelligence (
  owner text PRIMARY KEY,
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  monitor jsonb NOT NULL,
  notified jsonb NOT NULL DEFAULT '{}'::jsonb,
  next_run timestamptz NOT NULL DEFAULT now()
);
