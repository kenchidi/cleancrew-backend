-- CleanCrew Staff Logins, Role Permissions & Attribution
-- Safe to run multiple times (idempotent).

ALTER TABLE staff ADD COLUMN IF NOT EXISTS access_role text NOT NULL DEFAULT 'attendant';
ALTER TABLE staff ADD COLUMN IF NOT EXISTS pin_hash text;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS login_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_staff_user_login
    ON staff (user_id, login_enabled)
    WHERE login_enabled = true;
