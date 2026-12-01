CREATE TABLE public.exercise_pain_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  workout_session_id uuid,
  plan_id uuid,
  exercise_name text NOT NULL,
  region text NOT NULL,
  intensity text NOT NULL CHECK (intensity IN ('leve','moderada','forte')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exercise_pain_reports_unique UNIQUE NULLS NOT DISTINCT (student_id, workout_session_id, exercise_name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exercise_pain_reports TO authenticated;
GRANT ALL ON public.exercise_pain_reports TO service_role;
ALTER TABLE public.exercise_pain_reports ENABLE ROW LEVEL SECURITY;
CREATE INDEX exercise_pain_reports_student_created_idx ON public.exercise_pain_reports (student_id, created_at DESC);
CREATE INDEX exercise_pain_reports_created_idx ON public.exercise_pain_reports (created_at DESC);
CREATE POLICY "Own or admin read pain" ON public.exercise_pain_reports FOR SELECT TO authenticated
  USING (student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Own insert pain" ON public.exercise_pain_reports FOR INSERT TO authenticated
  WITH CHECK (student_id = (select auth.uid()));
CREATE POLICY "Own update pain" ON public.exercise_pain_reports FOR UPDATE TO authenticated
  USING (student_id = (select auth.uid())) WITH CHECK (student_id = (select auth.uid()));
CREATE POLICY "Own delete pain" ON public.exercise_pain_reports FOR DELETE TO authenticated
  USING (student_id = (select auth.uid()));
CREATE TRIGGER exercise_pain_reports_touch BEFORE UPDATE ON public.exercise_pain_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TABLE public.missed_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  plan_id uuid,
  day_name text NOT NULL,
  scheduled_date date NOT NULL,
  reason text NOT NULL CHECK (reason IN ('doente','dor_lesao','sem_tempo','viagem','outro')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT missed_sessions_unique UNIQUE (student_id, scheduled_date, day_name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.missed_sessions TO authenticated;
GRANT ALL ON public.missed_sessions TO service_role;
ALTER TABLE public.missed_sessions ENABLE ROW LEVEL SECURITY;
CREATE INDEX missed_sessions_date_idx ON public.missed_sessions (scheduled_date DESC);
CREATE POLICY "Own or admin read missed" ON public.missed_sessions FOR SELECT TO authenticated
  USING (student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Own insert missed" ON public.missed_sessions FOR INSERT TO authenticated
  WITH CHECK (student_id = (select auth.uid()));
CREATE POLICY "Own update missed" ON public.missed_sessions FOR UPDATE TO authenticated
  USING (student_id = (select auth.uid())) WITH CHECK (student_id = (select auth.uid()));
CREATE POLICY "Own delete missed" ON public.missed_sessions FOR DELETE TO authenticated
  USING (student_id = (select auth.uid()));