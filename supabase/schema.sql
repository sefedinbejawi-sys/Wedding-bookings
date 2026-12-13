-- QAAATI PRO 2.0 — Optional Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Deploy this SQL in your Supabase project if you enable multi-device cloud sync.

CREATE TABLE IF NOT EXISTS halls (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_user_id UUID REFERENCES auth.users(id),
  currency TEXT NOT NULL DEFAULT 'د.ج',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  hall_id TEXT NOT NULL REFERENCES halls(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  date DATE NOT NULL,
  period TEXT NOT NULL CHECK (period IN ('full_day', 'half_day_morning', 'half_day_evening')),
  guests_count INTEGER NOT NULL CHECK (guests_count > 0),
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount >= 0),
  paid_amount NUMERIC(14,2) NOT NULL CHECK (paid_amount >= 0 AND paid_amount <= total_amount),
  notes TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hall_id, receipt_number)
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  hall_id TEXT NOT NULL REFERENCES halls(id) ON DELETE CASCADE,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL,
  date DATE NOT NULL,
  kind TEXT NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment', 'reversal', 'adjustment')),
  reference_payment_id TEXT,
  reversal_reason TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_idempotency (
  idempotency_key TEXT PRIMARY KEY,
  hall_id TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE halls ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "hall_owner_halls" ON halls
  FOR ALL USING (auth.uid() = owner_user_id);

CREATE POLICY "hall_owner_bookings" ON bookings
  FOR ALL USING (
    EXISTS (SELECT 1 FROM halls h WHERE h.id = bookings.hall_id AND h.owner_user_id = auth.uid())
  );

CREATE POLICY "hall_owner_payments" ON payments
  FOR ALL USING (
    EXISTS (SELECT 1 FROM halls h WHERE h.id = payments.hall_id AND h.owner_user_id = auth.uid())
  );
