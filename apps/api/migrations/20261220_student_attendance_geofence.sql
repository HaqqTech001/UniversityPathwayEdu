-- UPEC student self-service attendance with verified on-campus location.
-- The geofence remains fail-closed until ATTENDANCE_LATITUDE/LONGITUDE are configured.
ALTER TABLE public.upec_academic_attendance
  ADD COLUMN IF NOT EXISTS check_in_source text NOT NULL DEFAULT 'staff',
  ADD COLUMN IF NOT EXISTS location_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision,
  ADD COLUMN IF NOT EXISTS location_accuracy_m double precision;

ALTER TABLE public.upec_academic_attendance
  DROP CONSTRAINT IF EXISTS upec_academic_attendance_check_in_source_check;
ALTER TABLE public.upec_academic_attendance
  ADD CONSTRAINT upec_academic_attendance_check_in_source_check
  CHECK (check_in_source IN ('staff','student'));

ALTER TABLE public.upec_academic_attendance
  DROP CONSTRAINT IF EXISTS upec_academic_attendance_location_evidence_check;
ALTER TABLE public.upec_academic_attendance
  ADD CONSTRAINT upec_academic_attendance_location_evidence_check
  CHECK (
    (check_in_source = 'staff')
    OR
    (check_in_source = 'student' AND location_verified = true
      AND latitude IS NOT NULL AND longitude IS NOT NULL
      AND location_accuracy_m IS NOT NULL)
  );

-- One student has one attendance result per scheduled day, regardless of entry source.
CREATE UNIQUE INDEX IF NOT EXISTS upec_attendance_one_student_per_day
  ON public.upec_academic_attendance (student_id, attendance_date);

DROP INDEX IF EXISTS public.upec_attendance_one_student_self_checkin_per_day;

CREATE INDEX IF NOT EXISTS upec_attendance_student_date_idx
  ON public.upec_academic_attendance (student_id, attendance_date DESC);

CREATE TABLE IF NOT EXISTS public.upec_academic_attendance_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id uuid NOT NULL REFERENCES public.upec_academic_attendance(id) ON DELETE RESTRICT,
  actor_account_id uuid NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL CHECK (action IN ('created','corrected')),
  previous_status text,
  new_status text NOT NULL CHECK (new_status IN ('present','absent','late','excused')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS upec_attendance_audit_attendance_idx
  ON public.upec_academic_attendance_audit (attendance_id, created_at DESC);

ALTER TABLE public.upec_academic_attendance_audit ENABLE ROW LEVEL SECURITY;
