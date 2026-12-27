-- Run this once, manually, only on the dedicated grade-cycle test database.
-- The integration test refuses to run unless this marker already exists.
CREATE TABLE IF NOT EXISTS public.tkd365_grade_cycle_test_guard (
  marker text PRIMARY KEY
    CHECK (marker = 'isolated-grade-cycle-test-database'),
  installed_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.tkd365_grade_cycle_test_guard (marker)
VALUES ('isolated-grade-cycle-test-database')
ON CONFLICT (marker) DO NOTHING;
