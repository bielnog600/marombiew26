CREATE OR REPLACE FUNCTION public.real_workout_set_volume(_weight numeric,_reps integer,_parts jsonb) RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE WHEN jsonb_typeof(_parts)='array' AND jsonb_array_length(_parts)>0 THEN coalesce((SELECT sum(CASE WHEN p->>'completed'='false' THEN 0 ELSE CASE WHEN replace(p->>'weight',',','.') ~ '^\d+(\.\d+)?$' THEN replace(p->>'weight',',','.')::numeric ELSE 0 END * CASE WHEN p->>'reps' ~ '^\d+$' THEN (p->>'reps')::integer ELSE 0 END END) FROM jsonb_array_elements(_parts) p),0) ELSE coalesce(_weight,0)*coalesce(_reps,0) END
$$;
REVOKE ALL ON FUNCTION public.real_workout_set_volume(numeric,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.real_workout_set_volume(numeric,integer,jsonb) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guard_real_workout_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer; all_n integer; ex_n integer; vol numeric; first_t timestamptz; last_t timestamptz; valid boolean;
BEGIN
 SELECT count(*) FILTER(WHERE coalesce(set_type,'work')='work'),count(*),count(DISTINCT exercise_name),coalesce(sum(public.real_workout_set_volume(weight_kg,reps,sub_records)) FILTER(WHERE coalesce(set_type,'work')='work'),0),min(performed_at),max(performed_at) INTO n,all_n,ex_n,vol,first_t,last_t FROM public.exercise_set_logs WHERE session_id=NEW.id AND student_id=NEW.student_id;
 valid:=n>=3 AND greatest(coalesce(extract(epoch FROM last_t-first_t),0),coalesce(extract(epoch FROM NEW.last_active_at-NEW.started_at),0))>=600;
 NEW.counts_as_workout:=valid; NEW.total_sets:=all_n; NEW.exercises_completed:=ex_n; NEW.total_volume_kg:=vol;
 NEW.duration_minutes:=floor(CASE WHEN last_t>first_t THEN extract(epoch FROM last_t-first_t) ELSE greatest(0,coalesce(extract(epoch FROM NEW.last_active_at-NEW.started_at),0)) END/60)::integer;
 IF NEW.status='completed' AND NOT valid THEN NEW.status:='abandoned'; NEW.completion_source:='too_short'; END IF;
 IF NEW.status IN ('partial','abandoned') AND valid THEN NEW.status:='completed'; NEW.completion_source:='auto'; END IF;
 IF NEW.status<>'in_progress' THEN NEW.completed_at:=coalesce(last_t,NEW.last_active_at,NEW.completed_at); END IF;
 RETURN NEW;
END $$;
UPDATE public.workout_sessions w SET total_volume_kg=coalesce((SELECT sum(public.real_workout_set_volume(weight_kg,reps,sub_records)) FROM public.exercise_set_logs l WHERE l.session_id=w.id AND l.student_id=w.student_id AND coalesce(l.set_type,'work')='work'),0) WHERE EXISTS(SELECT 1 FROM public.exercise_set_logs l WHERE l.session_id=w.id AND jsonb_typeof(l.sub_records)='array');