CREATE OR REPLACE FUNCTION public.close_previous_real_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.status='in_progress' AND NOT EXISTS(SELECT 1 FROM public.workout_sessions WHERE id=NEW.id) THEN PERFORM public.close_idle_real_workouts(NEW.student_id,true); END IF;
 RETURN NEW;
END $$;
UPDATE public.daily_tracking d SET workout_completed=exists(SELECT 1 FROM public.workout_sessions w WHERE w.student_id=d.student_id AND w.counts_as_workout AND (coalesce(w.started_at,w.created_at) AT TIME ZONE 'Europe/Lisbon')::date=d.date)
WHERE d.workout_completed IS DISTINCT FROM exists(SELECT 1 FROM public.workout_sessions w WHERE w.student_id=d.student_id AND w.counts_as_workout AND (coalesce(w.started_at,w.created_at) AT TIME ZONE 'Europe/Lisbon')::date=d.date);