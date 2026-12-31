CREATE TABLE IF NOT EXISTS owner_daily_delivery(
 store_id text NOT NULL, day date NOT NULL, attempted timestamptz NOT NULL DEFAULT now(),
 sent boolean NOT NULL DEFAULT false, PRIMARY KEY(store_id,day)
);
