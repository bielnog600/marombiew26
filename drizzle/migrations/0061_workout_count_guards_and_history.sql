CREATE OR REPLACE VIEW public.workout_progression_logs WITH (security_invoker=true) AS SELECT l.* FROM public.exercise_set_logs l WHERE EXISTS(SELECT 1 FROM public.workout_sessions w WHERE w.id=l.session_id AND w.student_id=l.student_id AND w.counts_as_workout);
GRANT SELECT ON public.workout_progression_logs TO authenticated;
GRANT ALL ON public.workout_progression_logs TO service_role;
CREATE OR REPLACE FUNCTION public.guard_real_workout_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; all_n integer; ex_n integer; vol numeric; first_t timestamptz; last_t timestamptz; valid boolean;
BEGIN
 SELECT count(*) FILTER(WHERE coalesce(set_type,'work')='work'),count(*),count(DISTINCT exercise_name),coalesce(sum(coalesce(weight_kg,0)*coalesce(reps,0)) FILTER(WHERE coalesce(set_type,'work')='work'),0),min(performed_at),max(performed_at) INTO n,all_n,ex_n,vol,first_t,last_t FROM public.exercise_set_logs WHERE session_id=NEW.id AND student_id=NEW.student_id;
 valid := n>=3 AND greatest(coalesce(extract(epoch FROM last_t-first_t),0),coalesce(extract(epoch FROM NEW.last_active_at-NEW.started_at),0))>=600;
 NEW.counts_as_workout := valid;
 NEW.total_sets:=all_n; NEW.exercises_completed:=ex_n; NEW.total_volume_kg:=vol;
 NEW.duration_minutes:=floor(CASE WHEN last_t>first_t THEN extract(epoch FROM last_t-first_t) ELSE greatest(0,coalesce(extract(epoch FROM NEW.last_active_at-NEW.started_at),0)) END/60)::integer;
 IF NEW.status='completed' AND NOT valid THEN NEW.status:='abandoned'; NEW.completion_source:='too_short'; END IF;
 IF NEW.status IN ('partial','abandoned') AND valid THEN NEW.status:='completed'; NEW.completion_source:='auto'; END IF;
 IF NEW.status<>'in_progress' THEN NEW.completed_at:=coalesce(last_t,NEW.last_active_at,NEW.completed_at); END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.close_idle_real_workouts(_student uuid DEFAULT NULL, _new boolean DEFAULT false) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record; m record; changed integer:=0;
BEGIN
 IF coalesce(auth.role(),'')='authenticated' AND (_student IS NULL OR (auth.uid() IS DISTINCT FROM _student AND NOT public.has_role(auth.uid(),'admin'))) THEN RAISE EXCEPTION 'not authorized'; END IF;
 FOR w IN SELECT * FROM public.workout_sessions WHERE (_student IS NULL OR student_id=_student) AND status IN ('in_progress','abandoned') AND (_new OR coalesce(last_active_at,started_at,created_at)<=now()-interval '2 hours') FOR UPDATE LOOP
 SELECT * INTO m FROM public.workout_count_metrics(w.id);
 IF w.status='abandoned' AND m.sets=0 THEN CONTINUE; END IF;
 UPDATE public.workout_sessions SET status=CASE WHEN m.qualifies THEN 'completed' ELSE 'abandoned' END,completion_source=CASE WHEN m.qualifies THEN 'auto' ELSE 'too_short' END,
 completed_at=coalesce(m.last_set,w.last_active_at,w.started_at),duration_minutes=m.minutes,total_sets=m.sets,exercises_completed=m.exercises,total_volume_kg=m.volume WHERE id=w.id AND (status,completion_source) IS DISTINCT FROM (CASE WHEN m.qualifies THEN 'completed' ELSE 'abandoned' END,CASE WHEN m.qualifies THEN 'auto' ELSE 'too_short' END);
 IF FOUND THEN changed:=changed+1; END IF;
 END LOOP;
 RETURN changed;
END $$;
CREATE OR REPLACE FUNCTION public.guard_real_workout_day() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 NEW.workout_completed:=exists(SELECT 1 FROM public.workout_sessions WHERE student_id=NEW.student_id AND counts_as_workout AND (coalesce(started_at,created_at) AT TIME ZONE 'Europe/Lisbon')::date=NEW.date);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_real_workout_day() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_real_workout_day BEFORE INSERT OR UPDATE ON public.daily_tracking FOR EACH ROW EXECUTE FUNCTION public.guard_real_workout_day();

CREATE OR REPLACE FUNCTION public.set_logs_since(_student_ids uuid[], _since timestamptz, _compact boolean DEFAULT true) RETURNS json LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT coalesce(json_agg(CASE WHEN _compact THEN json_build_object(
 'id',l.id,'student_id',l.student_id,'exercise_name',l.exercise_name,'reps',l.reps,'weight_kg',l.weight_kg,'rpe',l.rpe,'rir',l.rir,'set_type',l.set_type,'set_number',l.set_number,'performed_at',l.performed_at,'phase',l.phase,'session_id',l.session_id,'sub_records',l.sub_records,'source',l.source)
 ELSE row_to_json(l) END ORDER BY l.performed_at DESC,l.id ASC),'[]'::json)
 FROM public.workout_progression_logs l WHERE l.student_id=ANY(_student_ids) AND l.performed_at>=_since
$$;