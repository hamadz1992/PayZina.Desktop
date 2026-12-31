-- Optional. Stores only one aggregate per approved device. No token or transaction data.
ALTER TABLE public.cloud_devices ADD COLUMN IF NOT EXISTS care_status jsonb;
