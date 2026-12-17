-- CleanCrew Auto Wash & Detailing: Saved Vehicles (Plate Lookup)
-- Safe to run multiple times (idempotent).

CREATE TABLE IF NOT EXISTS vehicles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    plate_norm text NOT NULL,
    plate text NOT NULL,
    vehicle_type text DEFAULT 'Sedan',
    vehicle_make text,
    vehicle_colour text,
    client_name text,
    phone text,
    visit_count integer NOT NULL DEFAULT 1,
    last_visited_at timestamptz DEFAULT now(),
    created_at timestamptz DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicles_user_plate_norm
    ON vehicles (user_id, plate_norm);

CREATE INDEX IF NOT EXISTS idx_vehicles_user_recent
    ON vehicles (user_id, last_visited_at DESC);

ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'vehicles' AND policyname = 'Users manage own vehicles'
    ) THEN
        CREATE POLICY "Users manage own vehicles" ON vehicles
            FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;
END $$;
