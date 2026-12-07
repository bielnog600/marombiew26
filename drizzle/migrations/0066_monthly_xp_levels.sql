ALTER TABLE public.students_profile ADD COLUMN IF NOT EXISTS free_meal_blocked boolean NOT NULL DEFAULT false;

CREATE TABLE public.student_monthly_xp (
  student_id uuid NOT NULL,
  month date NOT NULL,
  xp integer NOT NULL DEFAULT 0,
  level text NOT NULL DEFAULT 'bronze',
  breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  closed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, month)
);
GRANT SELECT ON public.student_monthly_xp TO authenticated;
GRANT ALL ON public.student_monthly_xp TO service_role;
ALTER TABLE public.student_monthly_xp ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or admin read monthly xp" ON public.student_monthly_xp FOR SELECT TO authenticated
USING (student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX student_monthly_xp_month_idx ON public.student_monthly_xp (month, xp DESC);

CREATE TABLE public.student_free_meal_uses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  used_on date NOT NULL,
  week_start date NOT NULL,
  meal_index integer,
  meal_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, week_start)
);
GRANT SELECT, INSERT, DELETE ON public.student_free_meal_uses TO authenticated;
GRANT ALL ON public.student_free_meal_uses TO service_role;
ALTER TABLE public.student_free_meal_uses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or admin read free meals" ON public.student_free_meal_uses FOR SELECT TO authenticated
USING (student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Own insert free meals" ON public.student_free_meal_uses FOR INSERT TO authenticated
WITH CHECK (student_id = (select auth.uid()));
CREATE POLICY "Admin delete free meals" ON public.student_free_meal_uses FOR DELETE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.xp_level(_xp integer) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _xp >= 520 THEN 'diamante' WHEN _xp >= 450 THEN 'platina'
    WHEN _xp >= 350 THEN 'ouro' WHEN _xp >= 200 THEN 'prata' ELSE 'bronze' END
$$;

CREATE OR REPLACE FUNCTION public.compute_student_month_xp(_student uuid, _month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m_start date := date_trunc('month', _month)::date;
  m_end date := (date_trunc('month', _month) + interval '1 month - 1 day')::date;
  today date := (now() AT TIME ZONE 'Europe/Lisbon')::date;
  plan_days integer;
  d_treino date[]; d_dieta date[]; d_cardio date[];
  n_treinos int; n_semanas int := 0; n_dieta int; n_cardio int; n_pesagens int; n_seq int; total int;
BEGIN
  SELECT jsonb_array_length(conteudo_json->'days') INTO plan_days
  FROM ai_plans WHERE student_id = _student AND tipo = 'treino' AND coalesce(is_draft,false) = false
    AND jsonb_typeof(conteudo_json->'days') = 'array'
    AND (coalesce(published_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date <= m_end
  ORDER BY coalesce(published_at, created_at) DESC LIMIT 1;

  SELECT coalesce(array_agg(DISTINCT d), '{}') INTO d_treino FROM (
    SELECT (coalesce(started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date d
    FROM workout_sessions WHERE student_id = _student AND status = 'completed' AND counts_as_workout = true) x
  WHERE d BETWEEN m_start - 6 AND m_end;
  SELECT coalesce(array_agg(DISTINCT log_date), '{}') INTO d_dieta FROM meal_weigh_logs
    WHERE student_id = _student AND log_date BETWEEN m_start AND m_end;
  SELECT coalesce(array_agg(DISTINCT d), '{}') INTO d_cardio FROM (
      SELECT (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date d FROM cardio_sessions WHERE student_id = _student AND status = 'completed'
      UNION SELECT (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date FROM run_sessions WHERE student_id = _student AND status = 'completed'
      UNION SELECT (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date FROM tabata_sessions WHERE student_id = _student AND status = 'completed'
    ) c WHERE d BETWEEN m_start AND m_end;

  SELECT count(*) INTO n_treinos FROM unnest(d_treino) d WHERE d >= m_start;
  n_dieta := cardinality(d_dieta);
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

  total := n_treinos*10 + n_semanas*30 + n_dieta*5 + n_cardio*5 + n_pesagens*5 + n_seq*20;
  RETURN jsonb_build_object('month', m_start, 'xp', total, 'level', xp_level(total), 'plan_days', plan_days,
    'breakdown', jsonb_build_object(
      'treinos', jsonb_build_object('count', n_treinos, 'xp', n_treinos*10),
      'semanas', jsonb_build_object('count', n_semanas, 'xp', n_semanas*30),
      'dieta', jsonb_build_object('count', n_dieta, 'xp', n_dieta*5),
      'cardio', jsonb_build_object('count', n_cardio, 'xp', n_cardio*5),
      'pesagens', jsonb_build_object('count', n_pesagens, 'xp', n_pesagens*5),
      'sequencias', jsonb_build_object('count', n_seq, 'xp', n_seq*20)));
END $$;
REVOKE EXECUTE ON FUNCTION public.compute_student_month_xp(uuid, date) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_student_month_xp(uuid, date) TO service_role;

CREATE OR REPLACE FUNCTION public.benefit_level_for(_student uuid, _month date)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE prev date := (date_trunc('month', _month) - interval '1 month')::date; lv text;
BEGIN
  SELECT level INTO lv FROM student_monthly_xp WHERE student_id = _student AND month = prev;
  IF lv IS NULL THEN lv := compute_student_month_xp(_student, prev)->>'level'; END IF;
  RETURN lv;
END $$;
REVOKE EXECUTE ON FUNCTION public.benefit_level_for(uuid, date) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.benefit_level_for(uuid, date) TO service_role;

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
  RETURN res || jsonb_build_object('benefit_level', benefit_level_for(uid, cur),
    'free_meal_blocked', coalesce(blocked,false), 'free_meal_this_week', used, 'history', hist);
END $$;
REVOKE EXECUTE ON FUNCTION public.student_xp_status(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.student_xp_status(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_xp_ranking(_month date DEFAULT NULL)
RETURNS TABLE(student_id uuid, nome text, xp integer, level text, benefit_level text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m date := date_trunc('month', coalesce(_month, (now() AT TIME ZONE 'Europe/Lisbon')::date))::date; r jsonb;
BEGIN
  IF NOT has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'not allowed'; END IF;
  FOR student_id, nome IN
    SELECT sp.user_id, coalesce(p.nome, '') FROM students_profile sp LEFT JOIN profiles p ON p.user_id = sp.user_id
    WHERE coalesce(sp.ativo, true)
  LOOP
    r := compute_student_month_xp(student_id, m);
    xp := (r->>'xp')::int; level := r->>'level'; benefit_level := benefit_level_for(student_id, m);
    RETURN NEXT;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_xp_ranking(date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_xp_ranking(date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.close_xp_month(_month date) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m date := date_trunc('month', _month)::date; n int := 0; s uuid; r jsonb;
BEGIN
  FOR s IN SELECT user_id FROM students_profile LOOP
    r := compute_student_month_xp(s, m);
    INSERT INTO student_monthly_xp(student_id, month, xp, level, breakdown, closed_at)
    VALUES (s, m, (r->>'xp')::int, r->>'level', r->'breakdown', now())
    ON CONFLICT (student_id, month) DO UPDATE SET xp = EXCLUDED.xp, level = EXCLUDED.level,
      breakdown = EXCLUDED.breakdown, closed_at = now();
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.close_xp_month(date) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_xp_month(date) TO service_role;

CREATE OR REPLACE FUNCTION public.guard_free_meal_use() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE today date := (now() AT TIME ZONE 'Europe/Lisbon')::date;
BEGIN
  NEW.week_start := date_trunc('week', NEW.used_on)::date;
  IF NEW.used_on <> today OR extract(isodow FROM NEW.used_on) NOT IN (6,7) THEN
    RAISE EXCEPTION 'Refeição livre só no sábado ou domingo de hoje';
  END IF;
  IF EXISTS (SELECT 1 FROM students_profile WHERE user_id = NEW.student_id AND free_meal_blocked) THEN
    RAISE EXCEPTION 'Refeição livre bloqueada pelo personal';
  END IF;
  IF benefit_level_for(NEW.student_id, NEW.used_on) NOT IN ('ouro','platina','diamante') THEN
    RAISE EXCEPTION 'Refeição livre não disponível neste mês';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_guard_free_meal_use BEFORE INSERT ON public.student_free_meal_uses
FOR EACH ROW EXECUTE FUNCTION public.guard_free_meal_use();

SELECT public.close_xp_month((date_trunc('month', now() AT TIME ZONE 'Europe/Lisbon') - (g || ' month')::interval)::date)
FROM generate_series(1,6) g;

SELECT cron.schedule('close-xp-month', '10 0 1 * *',
  $$SELECT public.close_xp_month((date_trunc('month', now() AT TIME ZONE 'Europe/Lisbon') - interval '1 month')::date)$$);