ALTER TABLE public.workout_sessions ADD COLUMN IF NOT EXISTS counts_as_workout boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS workout_sessions_counted_student_time ON public.workout_sessions(student_id, completed_at DESC) WHERE counts_as_workout;
CREATE INDEX IF NOT EXISTS exercise_set_logs_session_time ON public.exercise_set_logs(session_id, performed_at);

CREATE OR REPLACE FUNCTION public.workout_count_metrics(_id uuid)
RETURNS TABLE(qualifies boolean, sets integer, exercises integer, volume numeric, minutes integer, last_set timestamptz)
LANGUAGE sql STABLE SET search_path = public AS $$
 SELECT count(l.id) FILTER(WHERE coalesce(l.set_type,'work')='work')>=3
 AND greatest(coalesce(extract(epoch FROM max(l.performed_at)-min(l.performed_at)),0),coalesce(extract(epoch FROM w.last_active_at-w.started_at),0))>=600,
 count(l.id)::integer,count(DISTINCT l.exercise_name)::integer,
 coalesce(sum(coalesce(l.weight_kg,0)*coalesce(l.reps,0)) FILTER(WHERE coalesce(l.set_type,'work')='work'),0),
 floor(CASE WHEN max(l.performed_at)>min(l.performed_at) THEN extract(epoch FROM max(l.performed_at)-min(l.performed_at)) ELSE greatest(0,coalesce(extract(epoch FROM w.last_active_at-w.started_at),0)) END/60)::integer,
 max(l.performed_at)
 FROM public.workout_sessions w LEFT JOIN public.exercise_set_logs l ON l.session_id=w.id AND l.student_id=w.student_id WHERE w.id=_id GROUP BY w.id
$$;
REVOKE ALL ON FUNCTION public.workout_count_metrics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workout_count_metrics(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_real_workout_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; first_t timestamptz; last_t timestamptz; valid boolean;
BEGIN
 SELECT count(*) FILTER(WHERE coalesce(set_type,'work')='work'),min(performed_at),max(performed_at) INTO n,first_t,last_t FROM public.exercise_set_logs WHERE session_id=NEW.id AND student_id=NEW.student_id;
 valid := n>=3 AND greatest(coalesce(extract(epoch FROM last_t-first_t),0),coalesce(extract(epoch FROM NEW.last_active_at-NEW.started_at),0))>=600;
 NEW.counts_as_workout := valid;
 IF NEW.status='completed' AND NOT valid THEN NEW.status:='abandoned'; NEW.completion_source:='too_short'; END IF;
 IF NEW.status IN ('partial','abandoned') AND valid THEN NEW.status:='completed'; NEW.completion_source:='auto'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_real_workout_count() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_real_workout_count BEFORE INSERT OR UPDATE ON public.workout_sessions FOR EACH ROW EXECUTE FUNCTION public.guard_real_workout_count();

CREATE OR REPLACE FUNCTION public.sync_real_workout_day() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d date; trained boolean;
BEGIN
 d := (coalesce(NEW.started_at,NEW.created_at) AT TIME ZONE 'Europe/Lisbon')::date;
 SELECT exists(SELECT 1 FROM public.workout_sessions WHERE student_id=NEW.student_id AND counts_as_workout AND (coalesce(started_at,created_at) AT TIME ZONE 'Europe/Lisbon')::date=d) INTO trained;
 INSERT INTO public.daily_tracking(student_id,date,workout_completed) VALUES(NEW.student_id,d,trained)
 ON CONFLICT(student_id,date) DO UPDATE SET workout_completed=excluded.workout_completed WHERE daily_tracking.workout_completed IS DISTINCT FROM excluded.workout_completed;
 IF NEW.calendar_event_id IS NOT NULL AND NEW.counts_as_workout THEN
 UPDATE public.calendar_event_students SET attendance_status='presente' WHERE event_id=NEW.calendar_event_id AND student_id=NEW.student_id AND attendance_status IN ('pendente','confirmado','falta');
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_real_workout_day() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sync_real_workout_day AFTER INSERT OR UPDATE OF counts_as_workout,status ON public.workout_sessions FOR EACH ROW EXECUTE FUNCTION public.sync_real_workout_day();

CREATE OR REPLACE FUNCTION public.refresh_real_workout_logs() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sid uuid; m record;
BEGIN
 FOR sid IN SELECT DISTINCT x FROM unnest(ARRAY[CASE WHEN TG_OP<>'DELETE' THEN NEW.session_id END,CASE WHEN TG_OP<>'INSERT' THEN OLD.session_id END]) x WHERE x IS NOT NULL LOOP
 SELECT * INTO m FROM public.workout_count_metrics(sid);
 UPDATE public.workout_sessions SET total_sets=m.sets,exercises_completed=m.exercises,total_volume_kg=m.volume,
 duration_minutes=m.minutes, completed_at=CASE WHEN status<>'in_progress' THEN coalesce(m.last_set,completed_at) ELSE coalesce(m.last_set,completed_at) END
 WHERE id=sid;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.refresh_real_workout_logs() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER refresh_real_workout_logs AFTER INSERT OR UPDATE OR DELETE ON public.exercise_set_logs FOR EACH ROW EXECUTE FUNCTION public.refresh_real_workout_logs();

CREATE OR REPLACE FUNCTION public.close_idle_real_workouts(_student uuid DEFAULT NULL, _new boolean DEFAULT false) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record; m record; changed integer:=0;
BEGIN
 IF current_user <> 'postgres' AND coalesce(auth.role(),'')<>'service_role' THEN
 IF _student IS NULL OR (auth.uid() IS DISTINCT FROM _student AND NOT public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'not authorized'; END IF;
 END IF;
 FOR w IN SELECT * FROM public.workout_sessions WHERE (_student IS NULL OR student_id=_student) AND status IN ('in_progress','abandoned') AND (_new OR coalesce(last_active_at,started_at,created_at)<=now()-interval '2 hours') FOR UPDATE LOOP
 SELECT * INTO m FROM public.workout_count_metrics(w.id);
 IF w.status='abandoned' AND m.sets=0 THEN CONTINUE; END IF;
 UPDATE public.workout_sessions SET status=CASE WHEN m.qualifies THEN 'completed' ELSE 'abandoned' END,completion_source=CASE WHEN m.qualifies THEN 'auto' ELSE 'too_short' END,
 completed_at=coalesce(m.last_set,w.last_active_at,w.started_at),duration_minutes=m.minutes,total_sets=m.sets,exercises_completed=m.exercises,total_volume_kg=m.volume WHERE id=w.id AND (status,completion_source) IS DISTINCT FROM (CASE WHEN m.qualifies THEN 'completed' ELSE 'abandoned' END,CASE WHEN m.qualifies THEN 'auto' ELSE 'too_short' END);
 IF FOUND THEN changed:=changed+1; END IF;
 END LOOP;
 RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.close_idle_real_workouts(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_idle_real_workouts(uuid,boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.close_previous_real_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.status='in_progress' THEN PERFORM public.close_idle_real_workouts(NEW.student_id,true); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.close_previous_real_workout() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER close_previous_real_workout BEFORE INSERT ON public.workout_sessions FOR EACH ROW EXECUTE FUNCTION public.close_previous_real_workout();

WITH metrics AS (SELECT w.id,w.status,m.* FROM public.workout_sessions w CROSS JOIN LATERAL public.workout_count_metrics(w.id) m)
UPDATE public.workout_sessions w SET counts_as_workout=m.qualifies,
 status=CASE WHEN m.qualifies AND (w.status<>'in_progress' OR coalesce(w.last_active_at,w.started_at,w.created_at)<=now()-interval '2 hours') THEN 'completed' WHEN NOT m.qualifies AND w.status<>'in_progress' THEN 'abandoned' ELSE w.status END,
 completion_source=CASE WHEN m.qualifies AND w.status<>'completed' AND (w.status<>'in_progress' OR coalesce(w.last_active_at,w.started_at,w.created_at)<=now()-interval '2 hours') THEN 'auto' WHEN NOT m.qualifies AND w.status<>'in_progress' THEN 'too_short' WHEN w.completion_source='automatic' THEN 'auto' ELSE w.completion_source END,
 completed_at=coalesce(m.last_set,w.completed_at),duration_minutes=m.minutes,total_sets=m.sets,exercises_completed=m.exercises,total_volume_kg=m.volume
 FROM metrics m WHERE w.id=m.id;
SELECT public.close_idle_real_workouts(NULL,false);

CREATE OR REPLACE FUNCTION public.consultoria_workout_counts(_student_ids uuid[], _since timestamptz)
RETURNS TABLE(student_id uuid,workouts_30d integer) LANGUAGE sql STABLE SET search_path = '' AS $$
 WITH sessions AS (
 SELECT w.student_id FROM public.workout_sessions w WHERE w.student_id=ANY(_student_ids) AND w.completed_at>=_since AND w.counts_as_workout
 UNION ALL SELECT t.student_id FROM public.tabata_sessions t WHERE t.student_id=ANY(_student_ids) AND t.completed_at>=_since AND t.status='completed'
 UNION ALL SELECT c.student_id FROM public.cardio_sessions c WHERE c.student_id=ANY(_student_ids) AND c.completed_at>=_since AND c.status='completed'
 UNION ALL SELECT r.student_id FROM public.run_sessions r WHERE r.student_id=ANY(_student_ids) AND r.completed_at>=_since AND r.status='completed')
 SELECT s.student_id,count(*)::integer FROM sessions s GROUP BY s.student_id
$$;
SELECT cron.schedule('close-idle-real-workouts','0 3 * * *',$job$SELECT public.close_idle_real_workouts(NULL,false);$job$);