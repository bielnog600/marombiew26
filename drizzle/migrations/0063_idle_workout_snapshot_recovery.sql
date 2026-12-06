CREATE OR REPLACE FUNCTION public.flush_real_workout_snapshot(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.exercise_set_logs(student_id,session_id,exercise_name,set_number,reps,weight_kg,set_type,performed_at,phase,day_name,exercise_slot_id,training_method,sub_records)
 SELECT w.student_id,w.id,upper(regexp_replace(trim(w.session_state->'exerciseNames'->>e.key::integer),'\s+',' ','g')),s.ordinality::integer,
 CASE WHEN s.value->>'reps' ~ '^\d+$' THEN (s.value->>'reps')::integer ELSE NULL END,
 CASE WHEN replace(s.value->>'weight',',','.') ~ '^\d+(\.\d+)?$' THEN replace(s.value->>'weight',',','.')::numeric ELSE NULL END,
 coalesce(w.session_state->'plannedSetTypes'->e.key::integer->>(s.ordinality::integer-1),'work'),
 coalesce(w.last_active_at,w.started_at,w.created_at),w.phase,w.day_name,
 w.session_state->'exerciseSlotIds'->>e.key::integer,w.session_state->'executionMethods'->>e.key::integer,s.value->'subRecords'
 FROM public.workout_sessions w CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(w.session_state->'sets')='object' THEN w.session_state->'sets' ELSE '{}'::jsonb END) e
 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(e.value)='array' THEN e.value ELSE '[]'::jsonb END) WITH ORDINALITY s(value,ordinality)
 WHERE w.id=_id AND coalesce(w.source,'student')<>'admin' AND e.key ~ '^\d+$' AND nullif(w.session_state->'exerciseNames'->>e.key::integer,'') IS NOT NULL
 AND (s.value->>'completed'='true' OR (
 s.value->>'reps' ~ '^[1-9]\d*(s|seg|sec)?$' AND (
 replace(s.value->>'weight',',','.') ~ '^\d+(\.\d+)?$' AND replace(s.value->>'weight',',','.')::numeric>0
 OR upper(w.session_state->'exerciseNames'->>e.key::integer) ~ '(PRANCHA|FLEX[ÃA]O|BARRA FIXA|ABDOMINAL|MOBILIDADE|ALONGAMENTO|PESO CORPORAL)')))
 ON CONFLICT(session_id,student_id,exercise_name,set_number) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.flush_real_workout_snapshot(uuid) FROM PUBLIC,anon,authenticated;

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
 completed_at=coalesce(m.last_set,w.last_active_at,w.started_at),duration_minutes=m.minutes,total_sets=m.sets,exercises_completed=m.exercises,total_volume_kg=m.volume WHERE id=w.id AND (status,completion_source) IS DISTINCT FROM (CASE WHEN m.qualifies THEN 'completed' ELSE 'abandoned' END,CASE WHEN m.qualifies THEN 'auto' ELSE 'too_short' END);
 IF FOUND THEN changed:=changed+1; END IF;
 END LOOP;
 RETURN changed;
END $$;