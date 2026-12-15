-- CleanCrew: Anti-Theft, Audit Log, Cash Close & Printable Receipts Migration
-- Run in Supabase SQL Editor. Safe to re-run (idempotent).

-- 1. Soft-void & payment tracking on jobs
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS void_reason TEXT;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12,2) DEFAULT 0;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS payment_status TEXT;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS pickup_code TEXT;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS collected_at TIMESTAMPTZ;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS collection_override BOOLEAN DEFAULT FALSE;

-- 2. Soft-void on invoices
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS void_reason TEXT;

-- 3. Extend payments ledger so payments can link to jobs as well as invoices
ALTER TABLE payments ALTER COLUMN invoice_id DROP NOT NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS job_id UUID REFERENCES jobs(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_payments_user_paid_at ON payments(user_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_job_id ON payments(job_id);

-- 4. Append-only audit log
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL,
    reason TEXT,
    before_data JSONB,
    after_data JSONB,
    pin_approved BOOLEAN DEFAULT FALSE,
    actor_label TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON audit_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "audit_logs_owner_select" ON audit_logs;
CREATE POLICY "audit_logs_owner_select" ON audit_logs
    FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "audit_logs_owner_insert" ON audit_logs;
CREATE POLICY "audit_logs_owner_insert" ON audit_logs
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- 5. End-of-day cash close records
CREATE TABLE IF NOT EXISTS cash_closes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    close_date DATE NOT NULL,
    expected_cash NUMERIC(12,2) NOT NULL DEFAULT 0,
    counted_cash NUMERIC(12,2) NOT NULL DEFAULT 0,
    difference NUMERIC(12,2) NOT NULL DEFAULT 0,
    transfer_total NUMERIC(12,2) NOT NULL DEFAULT 0,
    pos_total NUMERIC(12,2) NOT NULL DEFAULT 0,
    other_total NUMERIC(12,2) NOT NULL DEFAULT 0,
    refund_cash_total NUMERIC(12,2) NOT NULL DEFAULT 0,
    notes TEXT,
    closed_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cash_closes_user_date ON cash_closes(user_id, close_date DESC);

ALTER TABLE cash_closes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cash_closes_owner_all" ON cash_closes;
CREATE POLICY "cash_closes_owner_all" ON cash_closes
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
