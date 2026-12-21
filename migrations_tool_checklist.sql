-- CleanCrew: Cleaning Job Tool Checklist & Return Check
-- Safe to run multiple times (idempotent).

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS tool_checklist jsonb DEFAULT '[]'::jsonb;
