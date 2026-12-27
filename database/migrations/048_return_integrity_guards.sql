BEGIN;

-- Database-level guards: these hold no matter which code path writes.
-- They only check new writes; historical rows are left untouched.

CREATE OR REPLACE FUNCTION pz_guard_return_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_status TEXT;
BEGIN
  SELECT status INTO v_status FROM sales WHERE id = NEW.sale_id FOR UPDATE;
  IF v_status = 'cancelled' THEN
    RAISE EXCEPTION 'PZ_RETURN_ON_CANCELLED' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION pz_guard_sale_cancel() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM returns WHERE sale_id = NEW.id) THEN
    RAISE EXCEPTION 'PZ_CANCEL_WITH_RETURNS' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION pz_guard_return_item() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_sold NUMERIC; v_sale UUID; v_returned NUMERIC;
BEGIN
  SELECT quantity, sale_id INTO v_sold, v_sale FROM sale_items WHERE id = NEW.sale_item_id FOR UPDATE;
  IF v_sale IS DISTINCT FROM (SELECT sale_id FROM returns WHERE id = NEW.return_id) THEN
    RAISE EXCEPTION 'PZ_RETURN_WRONG_SALE' USING ERRCODE = 'check_violation';
  END IF;
  SELECT COALESCE(SUM(quantity), 0) INTO v_returned FROM return_items
   WHERE sale_item_id = NEW.sale_item_id AND id IS DISTINCT FROM NEW.id;
  IF v_returned + NEW.quantity > v_sold THEN
    RAISE EXCEPTION 'PZ_RETURN_EXCEEDS_SOLD' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pz_guard_return_insert ON returns;
CREATE TRIGGER trg_pz_guard_return_insert BEFORE INSERT OR UPDATE OF sale_id ON returns
  FOR EACH ROW EXECUTE FUNCTION pz_guard_return_insert();

DROP TRIGGER IF EXISTS trg_pz_guard_sale_cancel ON sales;
CREATE TRIGGER trg_pz_guard_sale_cancel BEFORE UPDATE OF status ON sales
  FOR EACH ROW WHEN (NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION pz_guard_sale_cancel();

DROP TRIGGER IF EXISTS trg_pz_guard_return_item ON return_items;
CREATE TRIGGER trg_pz_guard_return_item BEFORE INSERT OR UPDATE OF quantity, sale_item_id, return_id ON return_items
  FOR EACH ROW EXECUTE FUNCTION pz_guard_return_item();

COMMIT;
