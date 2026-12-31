BEGIN;
-- A NULL receipt marks an abandoned attempt. Reconciliation can win the
-- unique-key race against a delayed HTTP request, preventing a late sale.
CREATE TABLE IF NOT EXISTS pos_sale_requests (
  request_id UUID PRIMARY KEY,
  cashier_id UUID NOT NULL,
  payload_hash TEXT,
  receipt JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((payload_hash IS NULL) = (receipt IS NULL))
);
COMMIT;
