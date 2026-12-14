-- Migration 032: rich job briefs (project format, shift, overtime, perks, gear split, screening questions, attachment)
ALTER TABLE crew_calls
    ADD COLUMN IF NOT EXISTS project_type VARCHAR(20),
    ADD COLUMN IF NOT EXISTS shift_hours SMALLINT,
    ADD COLUMN IF NOT EXISTS overtime_policy VARCHAR(500),
    ADD COLUMN IF NOT EXISTS perks TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS production_gear TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS screening_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS brief_file_key VARCHAR(500),
    ADD COLUMN IF NOT EXISTS brief_file_name VARCHAR(255);

ALTER TABLE crew_calls DROP CONSTRAINT IF EXISTS crew_calls_project_type_check;
ALTER TABLE crew_calls ADD CONSTRAINT crew_calls_project_type_check
    CHECK (project_type IS NULL OR project_type IN ('Commercial', 'Feature', 'Music Video', 'OTT', 'Short'));
ALTER TABLE crew_calls DROP CONSTRAINT IF EXISTS crew_calls_shift_hours_check;
ALTER TABLE crew_calls ADD CONSTRAINT crew_calls_shift_hours_check
    CHECK (shift_hours IS NULL OR shift_hours IN (8, 12));
ALTER TABLE crew_calls DROP CONSTRAINT IF EXISTS crew_calls_perks_check;
ALTER TABLE crew_calls ADD CONSTRAINT crew_calls_perks_check
    CHECK (perks <@ ARRAY['travel', 'food', 'stay']::text[]);
ALTER TABLE crew_calls DROP CONSTRAINT IF EXISTS crew_calls_screening_questions_check;
ALTER TABLE crew_calls ADD CONSTRAINT crew_calls_screening_questions_check
    CHECK (jsonb_typeof(screening_questions) = 'array' AND jsonb_array_length(screening_questions) <= 3);

ALTER TABLE crew_call_applications
    ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE job_postings
    ADD COLUMN IF NOT EXISTS project_type VARCHAR(20),
    ADD COLUMN IF NOT EXISTS shift_hours SMALLINT,
    ADD COLUMN IF NOT EXISTS overtime_policy VARCHAR(500),
    ADD COLUMN IF NOT EXISTS perks TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS brief_file_key VARCHAR(500);

ALTER TABLE job_postings DROP CONSTRAINT IF EXISTS job_postings_project_type_check;
ALTER TABLE job_postings ADD CONSTRAINT job_postings_project_type_check
    CHECK (project_type IS NULL OR project_type IN ('Commercial', 'Feature', 'Music Video', 'OTT', 'Short'));
ALTER TABLE job_postings DROP CONSTRAINT IF EXISTS job_postings_shift_hours_check;
ALTER TABLE job_postings ADD CONSTRAINT job_postings_shift_hours_check
    CHECK (shift_hours IS NULL OR shift_hours IN (8, 12));
ALTER TABLE job_postings DROP CONSTRAINT IF EXISTS job_postings_perks_check;
ALTER TABLE job_postings ADD CONSTRAINT job_postings_perks_check
    CHECK (perks <@ ARRAY['travel', 'food', 'stay']::text[]);
