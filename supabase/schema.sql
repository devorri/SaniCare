-- ============================================================================
-- SaniCare Vendo — Complete Supabase Schema (`sanicare_*` tables + RPCs + Storage)
-- Project: pjknydsdsgjijjzqifsh
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- 1. USERS & RFID CARDS (Table-based auth — no Supabase Auth)
CREATE TABLE IF NOT EXISTS public.sanicare_users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  identifier TEXT NOT NULL UNIQUE,          -- email or username
  mobile_number TEXT NOT NULL,
  rfid_uid TEXT NOT NULL UNIQUE,            -- uppercase colon-hex e.g. E4:7A:2B:91
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  credit NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. VENDO SLOTS & INVENTORY (A1: Sanitary Pouch ₱10.00, A2: Sanitary Pad ₱5.00)
CREATE TABLE IF NOT EXISTS public.sanicare_products (
  id TEXT PRIMARY KEY,
  slot TEXT NOT NULL UNIQUE,                -- A1, A2
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Hygiene' CHECK (category IN ('Hygiene', 'Sanitation', 'First Aid', 'Wellness')),
  description TEXT NOT NULL DEFAULT '',
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  max_stock INTEGER NOT NULL DEFAULT 20 CHECK (max_stock >= 1),
  unit TEXT NOT NULL DEFAULT '1 Piece',
  icon_type TEXT NOT NULL DEFAULT 'pouch',
  active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. GCASH TOP-UP REQUESTS & RECEIPT PROOFS
CREATE TABLE IF NOT EXISTS public.sanicare_topups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.sanicare_users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  user_identifier TEXT NOT NULL,
  mobile_number TEXT NOT NULL,
  rfid_uid TEXT NOT NULL,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 10),
  transaction_id TEXT NOT NULL,             -- 13-digit GCash Reference ID
  receipt_url TEXT NOT NULL,
  receipt_file_name TEXT NOT NULL DEFAULT 'gcash_receipt.png',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by TEXT,
  admin_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_sanicare_topups_status ON public.sanicare_topups(status);
CREATE INDEX IF NOT EXISTS idx_sanicare_topups_user_id ON public.sanicare_topups(user_id);

-- 4. GLOBAL AUDIT & ACTIVITY LOGS
CREATE TABLE IF NOT EXISTS public.sanicare_logs (
  id TEXT PRIMARY KEY,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  type TEXT NOT NULL CHECK (
    type IN (
      'dispense',
      'topup_request',
      'topup_approved',
      'topup_rejected',
      'credit_adjust',
      'register',
      'card_status'
    )
  ),
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  rfid_uid TEXT NOT NULL,
  amount NUMERIC(10, 2),
  balance_after NUMERIC(10, 2),
  item_name TEXT,
  slot TEXT,
  transaction_id TEXT,
  details TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sanicare_logs_timestamp ON public.sanicare_logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_sanicare_logs_user_id ON public.sanicare_logs(user_id);

-- 5. VENDO MACHINE TELEMETRY & LIVE UNREGISTERED RFID CAPTURE
CREATE TABLE IF NOT EXISTS public.sanicare_machines (
  machine_id TEXT PRIMARY KEY,
  location TEXT NOT NULL,
  online BOOLEAN NOT NULL DEFAULT true,
  rfid_reader TEXT NOT NULL DEFAULT 'MFRC522 13.56MHz — Ready',
  temperature_c NUMERIC(4, 1) NOT NULL DEFAULT 23.4,
  humidity_pct INTEGER NOT NULL DEFAULT 48,
  wifi_signal_pct INTEGER NOT NULL DEFAULT 94,
  last_scanned_uid TEXT,
  last_scanned_at TIMESTAMPTZ,
  last_heartbeat TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe upgrade if sanicare_machines already existed without last_scanned_uid
ALTER TABLE public.sanicare_machines ADD COLUMN IF NOT EXISTS last_scanned_uid TEXT;
ALTER TABLE public.sanicare_machines ADD COLUMN IF NOT EXISTS last_scanned_at TIMESTAMPTZ;

-- ============================================================================
-- ATOMIC RPC FUNCTIONS
-- ============================================================================

-- Atomic RFID Dispense (called by ESP32 and Web UI simulation)
CREATE OR REPLACE FUNCTION public.dispense_vendo_item(
  p_rfid_uid TEXT,
  p_product_id TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_clean_uid TEXT;
  v_user public.sanicare_users%ROWTYPE;
  v_product public.sanicare_products%ROWTYPE;
  v_balance_after NUMERIC(10, 2);
  v_log_id TEXT;
BEGIN
  v_clean_uid := UPPER(TRIM(p_rfid_uid));

  SELECT * INTO v_user
  FROM public.sanicare_users
  WHERE UPPER(rfid_uid) = v_clean_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    -- Capture unregistered RFID UID for Admin user registration auto-fill
    UPDATE public.sanicare_machines
    SET last_scanned_uid = v_clean_uid, last_scanned_at = now(), last_heartbeat = now()
    WHERE machine_id = 'SC-VENDO-01';

    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Unrecognized RFID card (' || v_clean_uid || '). Captured on SC-VENDO-01 for admin registration.'
    );
  END IF;

  IF v_user.status <> 'active' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'This RFID card is locked. Unlock it in the Member Portal or contact admin.'
    );
  END IF;

  SELECT * INTO v_product
  FROM public.sanicare_products
  WHERE id = p_product_id OR UPPER(slot) = UPPER(TRIM(p_product_id))
  FOR UPDATE;

  IF NOT FOUND OR NOT v_product.active THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Selected vending slot is unavailable.');
  END IF;

  IF v_product.stock <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', v_product.name || ' (Slot ' || v_product.slot || ') is out of stock.');
  END IF;

  IF v_user.credit < v_product.price THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Insufficient credit (Balance: ₱' || to_char(v_user.credit, 'FM999990.00') || ', Item: ₱' || to_char(v_product.price, 'FM999990.00') || ').'
    );
  END IF;

  v_balance_after := ROUND((v_user.credit - v_product.price)::NUMERIC, 2);
  v_log_id := 'log-' || to_char(extract(epoch from now())::BIGINT, 'FM999999999999') || '-' || substr(md5(random()::TEXT), 1, 5);

  UPDATE public.sanicare_users
  SET credit = v_balance_after
  WHERE id = v_user.id;

  UPDATE public.sanicare_products
  SET stock = stock - 1, updated_at = now()
  WHERE id = v_product.id;

  INSERT INTO public.sanicare_logs (
    id, timestamp, type, user_id, user_name, rfid_uid,
    amount, balance_after, item_name, slot, details
  ) VALUES (
    v_log_id, now(), 'dispense', v_user.id, v_user.full_name, v_user.rfid_uid,
    -v_product.price, v_balance_after, v_product.name, v_product.slot,
    'Dispensed ' || v_product.name || ' (Slot ' || v_product.slot || ') for ₱' || to_char(v_product.price, 'FM999990.00') || '.'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'log_id', v_log_id,
    'balance_after', v_balance_after,
    'slot', v_product.slot,
    'item_name', v_product.name,
    'price', v_product.price,
    'user_name', v_user.full_name,
    'rfid_uid', v_user.rfid_uid
  );
END;
$$;

-- Atomic Admin GCash Top-Up Approval (never update credit client-side)
CREATE OR REPLACE FUNCTION public.approve_gcash_topup(
  p_request_id TEXT,
  p_admin_identifier TEXT DEFAULT 'admin',
  p_admin_note TEXT DEFAULT 'Verified GCash receipt and credited to RFID.'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_req public.sanicare_topups%ROWTYPE;
  v_user public.sanicare_users%ROWTYPE;
  v_new_balance NUMERIC(10, 2);
  v_log_id TEXT;
BEGIN
  SELECT * INTO v_req
  FROM public.sanicare_topups
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Top-up request not found.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Request has already been processed.');
  END IF;

  SELECT * INTO v_user
  FROM public.sanicare_users
  WHERE id = v_req.user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Associated user not found.');
  END IF;

  v_new_balance := ROUND((v_user.credit + v_req.amount)::NUMERIC, 2);
  v_log_id := 'log-' || to_char(extract(epoch from now())::BIGINT, 'FM999999999999') || '-' || substr(md5(random()::TEXT), 1, 5);

  UPDATE public.sanicare_users
  SET credit = v_new_balance
  WHERE id = v_user.id;

  UPDATE public.sanicare_topups
  SET
    status = 'approved',
    reviewed_at = now(),
    reviewed_by = COALESCE(NULLIF(TRIM(p_admin_identifier), ''), 'admin'),
    admin_note = COALESCE(NULLIF(TRIM(p_admin_note), ''), 'Verified GCash receipt and credited to RFID.')
  WHERE id = v_req.id;

  INSERT INTO public.sanicare_logs (
    id, timestamp, type, user_id, user_name, rfid_uid,
    amount, balance_after, transaction_id, details
  ) VALUES (
    v_log_id, now(), 'topup_approved', v_user.id, v_user.full_name, v_user.rfid_uid,
    v_req.amount, v_new_balance, v_req.transaction_id,
    'GCash top-up approved by ' || COALESCE(NULLIF(TRIM(p_admin_identifier), ''), 'admin') ||
    ' (Ref: ' || v_req.transaction_id || '). Credited ₱' || to_char(v_req.amount, 'FM999990.00') || '.'
  );

  RETURN jsonb_build_object('ok', true, 'balance_after', v_new_balance);
END;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY & STORAGE BUCKET (`gcash-receipts`)
-- ============================================================================
ALTER TABLE public.sanicare_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sanicare_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sanicare_topups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sanicare_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sanicare_machines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sanicare_users_all" ON public.sanicare_users;
CREATE POLICY "sanicare_users_all" ON public.sanicare_users FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "sanicare_products_all" ON public.sanicare_products;
CREATE POLICY "sanicare_products_all" ON public.sanicare_products FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "sanicare_topups_all" ON public.sanicare_topups;
CREATE POLICY "sanicare_topups_all" ON public.sanicare_topups FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "sanicare_logs_all" ON public.sanicare_logs;
CREATE POLICY "sanicare_logs_all" ON public.sanicare_logs FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "sanicare_machines_all" ON public.sanicare_machines;
CREATE POLICY "sanicare_machines_all" ON public.sanicare_machines FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

INSERT INTO storage.buckets (id, name, public)
VALUES ('gcash-receipts', 'gcash-receipts', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "gcash_receipts_public_read" ON storage.objects;
CREATE POLICY "gcash_receipts_public_read"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'gcash-receipts');

DROP POLICY IF EXISTS "gcash_receipts_anon_upload" ON storage.objects;
CREATE POLICY "gcash_receipts_anon_upload"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'gcash-receipts');

-- ============================================================================
-- ENABLE REALTIME ON ALL 5 SANICARE TABLES
-- ============================================================================
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.sanicare_users; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.sanicare_products; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.sanicare_topups; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.sanicare_logs; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.sanicare_machines; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- SEED DATA: A1 Sanitary Pouch (₱10.00), A2 Sanitary Pad (₱5.00), SC-VENDO-01
-- ============================================================================
DELETE FROM public.sanicare_products
WHERE id NOT IN ('prod-a1', 'prod-a2');

INSERT INTO public.sanicare_products (id, slot, name, category, description, price, stock, max_stock, unit, icon_type, active)
VALUES
  ('prod-a1', 'A1', 'Sanitary Pouch', 'Hygiene', 'Individually sealed personal hygiene pouch with disposal bag and cleansing wipes.', 10.00, 14, 20, '1 Sealed Pouch', 'pouch', true),
  ('prod-a2', 'A2', 'Sanitary Pad', 'Hygiene', 'Individually wrapped, breathable cotton sanitary pad for everyday and emergency care.', 5.00, 18, 20, '1 Sealed Pad', 'pad', true)
ON CONFLICT (id) DO UPDATE SET
  slot = EXCLUDED.slot,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  unit = EXCLUDED.unit,
  icon_type = EXCLUDED.icon_type;

INSERT INTO public.sanicare_users (id, full_name, identifier, mobile_number, rfid_uid, password, role, credit, status)
VALUES
  ('usr-admin-1', 'SaniCare Clinic Admin', 'admin', '0917-842-9910', 'AD:00:00:01', 'admin123', 'admin', 0.00, 'active'),
  ('usr-member-1', 'Juan Dela Cruz', 'juan.delacruz', '0917-552-1843', 'E4:7A:2B:91', 'password123', 'user', 45.00, 'active'),
  ('usr-member-2', 'Maria Santos', 'maria.santos@campus.edu.ph', '0928-441-7720', 'A9:1C:84:3F', 'password123', 'user', 25.00, 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sanicare_machines (machine_id, location, online, rfid_reader, temperature_c, humidity_pct, wifi_signal_pct, last_scanned_uid)
VALUES
  ('SC-VENDO-01', 'Campus Health Clinic Lobby', true, 'MFRC522 13.56MHz — Ready', 23.4, 48, 94, NULL)
ON CONFLICT (machine_id) DO NOTHING;
