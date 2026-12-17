-- CleanCrew: Before/After Job Photos, Inventory Photos, and Daily Expense Tracker
-- Safe to run multiple times (idempotent).

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS before_photos jsonb DEFAULT '[]'::jsonb;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS after_photos jsonb DEFAULT '[]'::jsonb;

ALTER TABLE inventory ADD COLUMN IF NOT EXISTS photo_url text;

CREATE TABLE IF NOT EXISTS expenses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    expense_date date NOT NULL DEFAULT CURRENT_DATE,
    category text NOT NULL DEFAULT 'Supplies',
    amount numeric NOT NULL DEFAULT 0,
    method text NOT NULL DEFAULT 'Cash',
    note text,
    recorded_by text,
    created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_user_date
    ON expenses (user_id, expense_date DESC, created_at DESC);

ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'expenses' AND policyname = 'Users manage own expenses'
    ) THEN
        CREATE POLICY "Users manage own expenses" ON expenses
            FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;
END $$;
