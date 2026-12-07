CREATE OR REPLACE FUNCTION public.compute_student_month_xp(_student uuid, _month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m_start date := date_trunc('month', _month)::date;
  m_end date := (date_trunc('month', _month) + interval '1 month - 1 day')::date;
  today date := (now() AT TIME ZONE 'Europe/Lisbon')::date;
  plan_days integer; diet_meals integer;
  d_treino date[]; d_dieta date[]; d_cardio date[];
  n_treinos int; n_cargas int := 0; n_semanas int := 0; n_dieta_full int := 0; n_dieta_part int := 0;
  n_cardio int; n_pesagens int; n_seq int; total int;
BEGIN
  SELECT jsonb_array_length(conteudo_json->'days') INTO plan_days
  FROM ai_plans WHERE student_id = _student AND tipo = 'treino' AND coalesce(is_draft,false) = false
    AND jsonb_typeof(conteudo_json->'days') = 'array'
    AND (coalesce(published_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date <= m_end
  ORDER BY coalesce(published_at, created_at) DESC LIMIT 1;

  SELECT (SELECT min(jsonb_array_length(d->'meals')) FROM jsonb_array_elements(conteudo_json->'days') d
          WHERE jsonb_typeof(d->'meals') = 'array' AND jsonb_array_length(d->'meals') > 0) INTO diet_meals
  FROM ai_plans WHERE student_id = _student AND tipo = 'dieta' AND coalesce(is_draft,false) = false
    AND jsonb_typeof(conteudo_json->'days') = 'array'
    AND (coalesce(published_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date <= m_end
  ORDER BY coalesce(published_at, created_at) DESC LIMIT 1;

  SELECT coalesce(array_agg(DISTINCT d), '{}') INTO d_treino FROM (
    SELECT (coalesce(started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date d
    FROM workout_sessions WHERE student_id = _student AND status = 'completed' AND counts_as_workout = true) x
  WHERE d BETWEEN m_start - 6 AND m_end;

  -- +5: per day, at least one valid session where every work set of a load exercise has weight and reps
  SELECT count(DISTINCT d) INTO n_cargas FROM (
    SELECT (coalesce(ws.started_at, ws.created_at) AT TIME ZONE 'Europe/Lisbon')::date d, ws.id
    FROM workout_sessions ws
    WHERE ws.student_id = _student AND ws.status = 'completed' AND ws.counts_as_workout = true
      AND (coalesce(ws.started_at, ws.created_at) AT TIME ZONE 'Europe/Lisbon')::date BETWEEN m_start AND m_end
  ) s
  WHERE EXISTS (
    SELECT 1 FROM exercise_set_logs l WHERE l.session_id = s.id
      AND coalesce(l.set_type,'work') IN ('work','trabalho')
      AND lower(l.exercise_name) !~ '(mobilidade|alongamento|prancha)'
      AND EXISTS (SELECT 1 FROM exercise_set_logs h WHERE h.student_id = _student
                  AND lower(h.exercise_name) = lower(l.exercise_name) AND h.weight_kg > 0))
  AND NOT EXISTS (
    SELECT 1 FROM exercise_set_logs l WHERE l.session_id = s.id
      AND coalesce(l.set_type,'work') IN ('work','trabalho')
      AND lower(l.exercise_name) !~ '(mobilidade|alongamento|prancha)'
      AND EXISTS (SELECT 1 FROM exercise_set_logs h WHERE h.student_id = _student
                  AND lower(h.exercise_name) = lower(l.exercise_name) AND h.weight_kg > 0)
      AND NOT (coalesce(l.weight_kg,0) > 0 AND coalesce(l.reps,0) > 0));

  WITH per_day AS (
    SELECT d, count(DISTINCT mi) c FROM (
      SELECT log_date d, meal_index mi FROM meal_weigh_logs
        WHERE student_id = _student AND log_date BETWEEN m_start AND m_end
      UNION SELECT used_on, coalesce(meal_index, -1) FROM student_free_meal_uses
        WHERE student_id = _student AND used_on BETWEEN m_start AND m_end
    ) u GROUP BY d)
  SELECT coalesce(array_agg(d), '{}'),
         count(*) FILTER (WHERE diet_meals IS NOT NULL AND c >= diet_meals),
         count(*) FILTER (WHERE diet_meals IS NULL OR c < diet_meals)
    INTO d_dieta, n_dieta_full, n_dieta_part FROM per_day;

  SELECT coalesce(array_agg(DISTINCT d), '{}') INTO d_cardio FROM (
      SELECT (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date d FROM cardio_sessions WHERE student_id = _student AND status = 'completed'
      UNION SELECT (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date FROM run_sessions WHERE student_id = _student AND status = 'completed'
      UNION SELECT (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date FROM tabata_sessions WHERE student_id = _student AND status = 'completed'
    ) c WHERE d BETWEEN m_start AND m_end;

  SELECT count(*) INTO n_treinos FROM unnest(d_treino) d WHERE d >= m_start;
  n_cardio := cardinality(d_cardio);

  IF coalesce(plan_days,0) > 0 THEN
    SELECT count(*) INTO n_semanas FROM (
      SELECT date_trunc('week', d)::date wk, count(*) c FROM unnest(d_treino) d GROUP BY 1
    ) w WHERE (w.wk + 6) BETWEEN m_start AND m_end AND (w.wk + 6) < today AND w.c >= plan_days;
  END IF;

  SELECT count(DISTINCT date_trunc('week', data)) INTO n_pesagens FROM weight_logs
    WHERE student_id = _student AND data BETWEEN m_start AND m_end;

  SELECT coalesce(sum(len / 7),0) INTO n_seq FROM (
    SELECT count(*) len FROM (
      SELECT d - (row_number() OVER (ORDER BY d))::int grp
      FROM (SELECT DISTINCT d FROM unnest(d_treino || d_dieta || d_cardio) d WHERE d >= m_start) a
    ) b GROUP BY grp
  ) s;

  total := n_treinos*10 + n_cargas*5 + n_semanas*30 + n_dieta_full*10 + n_dieta_part*3 + n_cardio*5 + n_pesagens*5 + n_seq*20;
  RETURN jsonb_build_object('month', m_start, 'xp', total, 'level', xp_level(total), 'plan_days', plan_days, 'diet_meals', diet_meals,
    'breakdown', jsonb_build_object(
      'treinos', jsonb_build_object('count', n_treinos, 'xp', n_treinos*10),
      'cargas', jsonb_build_object('count', n_cargas, 'xp', n_cargas*5),
      'semanas', jsonb_build_object('count', n_semanas, 'xp', n_semanas*30),
      'dieta', jsonb_build_object('count', n_dieta_full, 'xp', n_dieta_full*10),
      'dieta_parcial', jsonb_build_object('count', n_dieta_part, 'xp', n_dieta_part*3),
      'cardio', jsonb_build_object('count', n_cardio, 'xp', n_cardio*5),
      'pesagens', jsonb_build_object('count', n_pesagens, 'xp', n_pesagens*5),
      'sequencias', jsonb_build_object('count', n_seq, 'xp', n_seq*20)));
END $$;
REVOKE EXECUTE ON FUNCTION public.compute_student_month_xp(uuid, date) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_student_month_xp(uuid, date) TO service_role;

-- Consecutive closed months ending the month before _month.
CREATE OR REPLACE FUNCTION public.xp_month_streaks(_student uuid, _month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m date := (date_trunc('month', _month) - interval '1 month')::date; lv text; first_lv text;
  plat int := 0; same int := 0; plat_done boolean := false; same_done boolean := false;
BEGIN
  LOOP
    SELECT level INTO lv FROM student_monthly_xp WHERE student_id = _student AND month = m;
    EXIT WHEN lv IS NULL;
    IF first_lv IS NULL THEN first_lv := lv; END IF;
    IF NOT plat_done THEN IF lv IN ('platina','diamante') THEN plat := plat + 1; ELSE plat_done := true; END IF; END IF;
    IF NOT same_done THEN IF lv = first_lv THEN same := same + 1; ELSE same_done := true; END IF; END IF;
    EXIT WHEN plat_done AND same_done;
    m := (m - interval '1 month')::date;
  END LOOP;
  RETURN jsonb_build_object('plat_streak', plat, 'level_streak', same, 'level_streak_level', first_lv);
END $$;
REVOKE EXECUTE ON FUNCTION public.xp_month_streaks(uuid, date) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.xp_month_streaks(uuid, date) TO service_role;

CREATE OR REPLACE FUNCTION public.student_xp_status(_student uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := coalesce(_student, auth.uid());
  cur date := date_trunc('month', now() AT TIME ZONE 'Europe/Lisbon')::date;
  wk date := date_trunc('week', now() AT TIME ZONE 'Europe/Lisbon')::date;
  res jsonb; blocked boolean; used jsonb; hist jsonb;
BEGIN
  IF uid IS NULL OR (uid <> auth.uid() AND NOT has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  res := compute_student_month_xp(uid, cur);
  SELECT coalesce(free_meal_blocked,false) INTO blocked FROM students_profile WHERE user_id = uid;
  SELECT to_jsonb(u) INTO used FROM (SELECT used_on, meal_index, meal_name FROM student_free_meal_uses
    WHERE student_id = uid AND week_start = wk) u;
  SELECT coalesce(jsonb_agg(jsonb_build_object('month', month, 'xp', xp, 'level', level) ORDER BY month DESC), '[]')
    INTO hist FROM (SELECT * FROM student_monthly_xp WHERE student_id = uid AND month < cur ORDER BY month DESC LIMIT 6) h;
  RETURN res || xp_month_streaks(uid, cur) || jsonb_build_object('benefit_level', benefit_level_for(uid, cur),
    'free_meal_blocked', coalesce(blocked,false), 'free_meal_this_week', used, 'history', hist);
END $$;
REVOKE EXECUTE ON FUNCTION public.student_xp_status(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.student_xp_status(uuid) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.admin_xp_ranking(date);
CREATE FUNCTION public.admin_xp_ranking(_month date DEFAULT NULL)
RETURNS TABLE(student_id uuid, nome text, xp integer, level text, benefit_level text, plat_streak integer, level_streak integer, level_streak_level text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m date := date_trunc('month', coalesce(_month, (now() AT TIME ZONE 'Europe/Lisbon')::date))::date; r jsonb; s jsonb;
BEGIN
  IF NOT has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'not allowed'; END IF;
  FOR student_id, nome IN
    SELECT sp.user_id, coalesce(p.nome, '') FROM students_profile sp LEFT JOIN profiles p ON p.user_id = sp.user_id
    WHERE coalesce(sp.ativo, true)
  LOOP
    r := compute_student_month_xp(student_id, m);
    s := xp_month_streaks(student_id, m);
    xp := (r->>'xp')::int; level := r->>'level'; benefit_level := benefit_level_for(student_id, m);
    plat_streak := (s->>'plat_streak')::int; level_streak := (s->>'level_streak')::int; level_streak_level := s->>'level_streak_level';
    RETURN NEXT;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_xp_ranking(date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_xp_ranking(date) TO authenticated, service_role;

SELECT public.close_xp_month((date_trunc('month', now() AT TIME ZONE 'Europe/Lisbon') - (g || ' month')::interval)::date)
FROM generate_series(1,6) g;