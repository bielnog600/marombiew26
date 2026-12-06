ALTER TABLE public.workout_sessions ADD COLUMN IF NOT EXISTS workout_count_repair_snapshot jsonb;
COMMENT ON COLUMN public.workout_sessions.workout_count_repair_snapshot IS 'Pre-repair values for batched-log duration recovery; not a backup of values before migration 0060. admin_was_completed uses completed_at_real or legacy admin rows without live-session meta.';
CREATE OR REPLACE FUNCTION public.real_workout_duration_seconds(_start timestamptz, _active timestamptz, _completed timestamptz, _first timestamptz, _last timestamptz) RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT greatest(0,coalesce(extract(epoch FROM greatest(_active,_completed,_last)-_start),0),coalesce(extract(epoch FROM _last-_first),0))
$$;
REVOKE ALL ON FUNCTION public.real_workout_duration_seconds(timestamptz,timestamptz,timestamptz,timestamptz,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.real_workout_duration_seconds(timestamptz,timestamptz,timestamptz,timestamptz,timestamptz) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.workout_count_metrics(_id uuid)
RETURNS TABLE(qualifies boolean, sets integer, exercises integer, volume numeric, minutes integer, last_set timestamptz)
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT (count(l.id) FILTER(WHERE coalesce(l.set_type,'work')='work')>=3 AND public.real_workout_duration_seconds(w.started_at,w.last_active_at,w.completed_at,min(l.performed_at),max(l.performed_at))>=600)
 OR (w.source='admin' AND w.status='completed' AND (w.completed_at_real IS NOT NULL OR coalesce(w.completion_source,'manual')='manual')),
 count(l.id)::integer,count(DISTINCT l.exercise_name)::integer,
 coalesce(sum(public.real_workout_set_volume(l.weight_kg,l.reps,l.sub_records)) FILTER(WHERE coalesce(l.set_type,'work')='work'),0),
 least(240,floor(public.real_workout_duration_seconds(w.started_at,w.last_active_at,w.completed_at,min(l.performed_at),max(l.performed_at))/60))::integer,max(l.performed_at)
 FROM public.workout_sessions w LEFT JOIN public.exercise_set_logs l ON l.session_id=w.id AND l.student_id=w.student_id WHERE w.id=_id GROUP BY w.id
$$;
CREATE OR REPLACE FUNCTION public.guard_real_workout_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer; all_n integer; ex_n integer; vol numeric; first_t timestamptz; last_t timestamptz; valid boolean; elapsed numeric;
BEGIN
 SELECT count(*) FILTER(WHERE coalesce(set_type,'work')='work'),count(*),count(DISTINCT exercise_name),coalesce(sum(public.real_workout_set_volume(weight_kg,reps,sub_records)) FILTER(WHERE coalesce(set_type,'work')='work'),0),min(performed_at),max(performed_at) INTO n,all_n,ex_n,vol,first_t,last_t FROM public.exercise_set_logs WHERE session_id=NEW.id AND student_id=NEW.student_id;
 elapsed:=public.real_workout_duration_seconds(NEW.started_at,NEW.last_active_at,NEW.completed_at,first_t,last_t);
 valid:=(n>=3 AND elapsed>=600) OR (NEW.source='admin' AND NEW.status='completed' AND (NEW.completed_at_real IS NOT NULL OR coalesce(NEW.completion_source,'manual')='manual'));
 NEW.counts_as_workout:=valid; NEW.total_sets:=all_n; NEW.exercises_completed:=ex_n; NEW.total_volume_kg:=vol;
 NEW.duration_minutes:=least(240,floor(elapsed/60))::integer;
 IF NEW.status='completed' AND NOT valid THEN NEW.status:='abandoned'; NEW.completion_source:='too_short'; END IF;
 IF NEW.status IN ('partial','abandoned') AND valid THEN NEW.status:='completed'; NEW.completion_source:='auto'; END IF;
 IF NEW.status<>'in_progress' THEN NEW.completed_at:=greatest(NEW.completed_at,NEW.last_active_at,last_t); END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.refresh_real_workout_logs() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid; m record;
BEGIN
 FOR sid IN SELECT DISTINCT x FROM unnest(ARRAY[CASE WHEN TG_OP<>'DELETE' THEN NEW.session_id END,CASE WHEN TG_OP<>'INSERT' THEN OLD.session_id END]) x WHERE x IS NOT NULL LOOP
 SELECT * INTO m FROM public.workout_count_metrics(sid);
 UPDATE public.workout_sessions SET total_sets=m.sets,exercises_completed=m.exercises,total_volume_kg=m.volume,duration_minutes=m.minutes,
 completed_at=CASE WHEN status<>'in_progress' THEN greatest(completed_at,last_active_at,m.last_set) ELSE completed_at END WHERE id=sid;
 END LOOP;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION public.close_idle_real_workouts(_student uuid DEFAULT NULL, _new boolean DEFAULT false) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w record; m record; changed integer:=0;
BEGIN
 IF coalesce(auth.role(),'')='authenticated' AND (_student IS NULL OR (auth.uid() IS DISTINCT FROM _student AND NOT public.has_role(auth.uid(),'admin'))) THEN RAISE EXCEPTION 'not authorized'; END IF;
 FOR w IN SELECT * FROM public.workout_sessions WHERE (_student IS NULL OR student_id=_student) AND status IN ('in_progress','abandoned') AND (_new OR coalesce(last_active_at,started_at,created_at)<=now()-interval '2 hours') FOR UPDATE LOOP
 PERFORM public.flush_real_workout_snapshot(w.id);
 SELECT * INTO m FROM public.workout_count_metrics(w.id);
 IF w.status='abandoned' AND m.sets=0 THEN CONTINUE; END IF;
 UPDATE public.workout_sessions SET status=CASE WHEN m.qualifies THEN 'completed' ELSE 'abandoned' END,completion_source=CASE WHEN m.qualifies THEN 'auto' ELSE 'too_short' END,
 completed_at=greatest(w.completed_at,w.last_active_at,m.last_set,w.started_at),duration_minutes=m.minutes,total_sets=m.sets,exercises_completed=m.exercises,total_volume_kg=m.volume
 WHERE id=w.id AND (status,completion_source,duration_minutes) IS DISTINCT FROM (CASE WHEN m.qualifies THEN 'completed' ELSE 'abandoned' END,CASE WHEN m.qualifies THEN 'auto' ELSE 'too_short' END,m.minutes);
 IF FOUND THEN changed:=changed+1; END IF;
 END LOOP;
 RETURN changed;
END $$;
WITH candidates AS MATERIALIZED (
 SELECT w.id,w.status,w.completion_source,w.duration_minutes,w.completed_at,w.last_active_at,w.counts_as_workout,
 (w.source='admin' AND (w.status='completed' OR w.completed_at_real IS NOT NULL OR w.session_state->'meta' IS NULL)) admin_was_completed,
 m.qualifies,m.minutes,m.last_set
 FROM public.workout_sessions w CROSS JOIN LATERAL public.workout_count_metrics(w.id) m
 WHERE w.workout_count_repair_snapshot IS NULL AND (w.completion_source IN ('too_short','auto') OR (w.source='admin' AND w.status='completed'))
)
UPDATE public.workout_sessions w SET
 workout_count_repair_snapshot=jsonb_build_object('status',c.status,'completion_source',c.completion_source,'duration_minutes',c.duration_minutes,'completed_at',c.completed_at,'last_active_at',c.last_active_at,'counts_as_workout',c.counts_as_workout,'admin_was_completed',c.admin_was_completed,'repaired_at',now()),
 status=CASE WHEN c.qualifies OR c.admin_was_completed THEN 'completed' ELSE 'abandoned' END,
 completion_source=CASE WHEN c.admin_was_completed THEN 'manual' WHEN c.qualifies THEN CASE WHEN c.completion_source='manual' THEN 'manual' ELSE 'auto' END ELSE 'too_short' END,
 duration_minutes=c.minutes,completed_at=greatest(c.completed_at,c.last_active_at,c.last_set)
 FROM candidates c WHERE w.id=c.id;
