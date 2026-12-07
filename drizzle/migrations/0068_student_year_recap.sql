CREATE OR REPLACE FUNCTION public.student_year_recap(_student uuid DEFAULT NULL, _year integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := coalesce(_student, auth.uid());
  y int := coalesce(_year, extract(year FROM now() AT TIME ZONE 'Europe/Lisbon')::int);
  y0 date := make_date(y,1,1); y1 date := make_date(y,12,31);
  cur_m date := date_trunc('month', now() AT TIME ZONE 'Europe/Lisbon')::date;
  nome text; treinos jsonb; forca jsonb; estilo jsonb; cardio jsonb; dieta jsonb; corpo jsonb; const jsonb; niveis jsonb;
  active_days date[]; my_xp int; rank_pos int; rank_total int;
BEGIN
  IF uid IS NULL OR (uid <> auth.uid() AND NOT has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'not allowed'; END IF;
  SELECT coalesce(p.nome,'') INTO nome FROM profiles p WHERE p.user_id = uid;

  CREATE TEMP TABLE IF NOT EXISTS _rs (id uuid, d date, hr int, dow int, mins numeric) ON COMMIT DROP;
  CREATE TEMP TABLE IF NOT EXISTS _rl (session_id uuid, ex text, grp text, w numeric, r int, at timestamptz) ON COMMIT DROP;
  TRUNCATE _rs; TRUNCATE _rl;
  INSERT INTO _rs SELECT ws.id, (coalesce(ws.started_at, ws.created_at) AT TIME ZONE 'Europe/Lisbon')::date,
      extract(hour FROM coalesce(ws.started_at, ws.created_at) AT TIME ZONE 'Europe/Lisbon')::int,
      extract(isodow FROM coalesce(ws.started_at, ws.created_at) AT TIME ZONE 'Europe/Lisbon')::int,
      least(coalesce(ws.duration_minutes, 0), 240)
    FROM workout_sessions ws WHERE ws.student_id = uid AND ws.status = 'completed' AND ws.counts_as_workout = true
      AND (coalesce(ws.started_at, ws.created_at) AT TIME ZONE 'Europe/Lisbon')::date BETWEEN y0 AND y1;
  INSERT INTO _rl SELECT l.session_id, l.exercise_name, nullif(trim(l.muscle_group),''), l.weight_kg, l.reps, coalesce(l.performed_at, l.created_at)
    FROM exercise_set_logs l JOIN _rs s ON s.id = l.session_id
    WHERE coalesce(l.set_type,'work') IN ('work','trabalho') AND coalesce(l.reps,0) BETWEEN 1 AND 100
      AND coalesce(l.weight_kg,0) BETWEEN 0 AND 500;

  SELECT jsonb_build_object('total', (SELECT count(*) FROM _rs),
    'por_mes', (SELECT jsonb_agg(coalesce(c,0) ORDER BY m) FROM generate_series(1,12) m LEFT JOIN
        (SELECT extract(month FROM d)::int mm, count(*) c FROM _rs GROUP BY 1) x ON x.mm = m),
    'toneladas', round(coalesce((SELECT sum(w*r) FROM _rl),0)/1000.0, 1),
    'favorito', (SELECT ex FROM _rl GROUP BY ex ORDER BY count(DISTINCT session_id) DESC, count(*) DESC LIMIT 1)) INTO treinos;

  SELECT coalesce(jsonb_agg(t ORDER BY pct DESC), '[]') INTO forca FROM (
    SELECT ex nome, first_w de, max_w ate, round((max_w - first_w) / first_w * 100)::int pct FROM (
      SELECT ex, (array_agg(w ORDER BY at))[1] first_w, max(w) max_w, count(DISTINCT session_id) ns
      FROM _rl WHERE w > 0 GROUP BY ex) e
    WHERE ns >= 2 AND first_w > 0 AND max_w > first_w AND max_w <= first_w * 5
    ORDER BY (max_w - first_w) / first_w DESC LIMIT 3) t;

  SELECT jsonb_build_object(
    'grupos', (SELECT coalesce(jsonb_agg(g ORDER BY pct DESC), '[]') FROM (
        SELECT initcap(grp) nome, round(count(*) * 100.0 / sum(count(*)) OVER ())::int pct
        FROM _rl WHERE grp IS NOT NULL GROUP BY grp ORDER BY count(*) DESC LIMIT 6) g),
    'periodo', (SELECT CASE WHEN hr < 12 THEN 'Manhã' WHEN hr < 18 THEN 'Tarde' ELSE 'Noite' END p FROM _rs
                GROUP BY 1 ORDER BY count(*) DESC LIMIT 1),
    'dia', (SELECT (ARRAY['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'])[dow] FROM _rs GROUP BY dow ORDER BY count(*) DESC LIMIT 1),
    'horas', round(coalesce((SELECT sum(mins) FROM _rs),0)/60.0)) INTO estilo;

  WITH c AS (
    SELECT coalesce(nullif(modality,''), 'Cardio') mod, coalesce(duration_seconds,0) s, (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date d
      FROM cardio_sessions WHERE student_id = uid AND status = 'completed'
    UNION ALL SELECT 'Corrida', coalesce(duration_s,0), (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date
      FROM run_sessions WHERE student_id = uid AND status = 'completed'
    UNION ALL SELECT 'TABATA', coalesce(duration_seconds,0), (coalesce(completed_at, started_at, created_at) AT TIME ZONE 'Europe/Lisbon')::date
      FROM tabata_sessions WHERE student_id = uid AND status = 'completed')
  SELECT jsonb_build_object('sessoes', count(*), 'horas', round(sum(least(s, 14400))/3600.0, 1),
    'modalidade', (SELECT mod FROM c WHERE d BETWEEN y0 AND y1 GROUP BY mod ORDER BY count(*) DESC LIMIT 1),
    'dias', coalesce(array_agg(DISTINCT d), '{}'))
  INTO cardio FROM c WHERE d BETWEEN y0 AND y1;

  WITH dd AS (SELECT DISTINCT log_date d FROM meal_weigh_logs WHERE student_id = uid AND log_date BETWEEN y0 AND y1)
  SELECT jsonb_build_object('dias', (SELECT count(*) FROM dd),
    'refeicoes', (SELECT count(*) FROM meal_weigh_logs WHERE student_id = uid AND log_date BETWEEN y0 AND y1),
    'sequencia', coalesce((SELECT max(n) FROM (SELECT count(*) n FROM (SELECT d - (row_number() OVER (ORDER BY d))::int g FROM dd) a GROUP BY g) b), 0),
    'datas', coalesce((SELECT array_agg(d) FROM dd), '{}')) INTO dieta;

  WITH av AS (
    SELECT a.created_at, an.peso, c.percentual_gordura gord, c.massa_magra mm FROM assessments a
      LEFT JOIN anthropometrics an ON an.assessment_id = a.id LEFT JOIN composition c ON c.assessment_id = a.id
    WHERE a.student_id = uid AND (a.created_at AT TIME ZONE 'Europe/Lisbon')::date BETWEEN y0 AND y1 AND an.peso BETWEEN 25 AND 350)
  SELECT CASE WHEN count(*) >= 2 THEN jsonb_build_object('fonte','avaliacao',
      'peso_de', (array_agg(peso ORDER BY created_at))[1], 'peso_ate', (array_agg(peso ORDER BY created_at DESC))[1],
      'gord_de', (array_agg(gord ORDER BY created_at))[1], 'gord_ate', (array_agg(gord ORDER BY created_at DESC))[1],
      'mm_de', (array_agg(mm ORDER BY created_at))[1], 'mm_ate', (array_agg(mm ORDER BY created_at DESC))[1]) END
  INTO corpo FROM av;
  IF corpo IS NULL THEN
    SELECT CASE WHEN count(*) >= 2 THEN jsonb_build_object('fonte','pesagem',
        'peso_de', (array_agg(peso ORDER BY data, created_at))[1], 'peso_ate', (array_agg(peso ORDER BY data DESC, created_at DESC))[1]) END
    INTO corpo FROM weight_logs WHERE student_id = uid AND data BETWEEN y0 AND y1 AND peso BETWEEN 25 AND 350;
  END IF;

  SELECT coalesce(array_agg(DISTINCT d ORDER BY d), '{}') INTO active_days FROM (
    SELECT d FROM _rs UNION SELECT jsonb_array_elements_text(cardio->'dias')::date
    UNION SELECT jsonb_array_elements_text(dieta->'datas')::date) x;
  SELECT jsonb_build_object('dias_ativos', cardinality(active_days),
    'datas', to_jsonb(active_days),
    'sequencia', coalesce((SELECT max(n) FROM (SELECT count(*) n FROM (SELECT d - (row_number() OVER (ORDER BY d))::int g FROM unnest(active_days) d) a GROUP BY g) b), 0),
    'pesagens', (SELECT count(*) FROM weight_logs WHERE student_id = uid AND data BETWEEN y0 AND y1),
    'fotos', (SELECT count(*) FROM assessment_photos p JOIN assessments a ON a.id = p.assessment_id
              WHERE a.student_id = uid AND (p.created_at AT TIME ZONE 'Europe/Lisbon')::date BETWEEN y0 AND y1)) INTO const;

  -- Year XP: closed months + live current month when it belongs to the year.
  WITH yx AS (
    SELECT sp.user_id sid, coalesce((SELECT sum(xp) FROM student_monthly_xp m WHERE m.student_id = sp.user_id
        AND m.month BETWEEN y0 AND y1 AND m.month < cur_m), 0)
      + CASE WHEN cur_m BETWEEN y0 AND y1 THEN (compute_student_month_xp(sp.user_id, cur_m)->>'xp')::int ELSE 0 END xp
    FROM students_profile sp WHERE coalesce(sp.ativo, true) OR sp.user_id = uid)
  SELECT (SELECT xp FROM yx WHERE sid = uid), (SELECT count(*) + 1 FROM yx WHERE xp > (SELECT xp FROM yx WHERE sid = uid)),
         (SELECT count(*) FROM yx WHERE xp > 0 OR sid = uid)
  INTO my_xp, rank_pos, rank_total;

  WITH lv AS (
    SELECT month, level FROM student_monthly_xp WHERE student_id = uid AND month BETWEEN y0 AND y1 AND month < cur_m
    UNION ALL SELECT cur_m, compute_student_month_xp(uid, cur_m)->>'level' WHERE cur_m BETWEEN y0 AND y1)
  SELECT jsonb_build_object(
    'melhor', (SELECT level FROM lv ORDER BY array_position(ARRAY['bronze','prata','ouro','platina','diamante'], level) DESC LIMIT 1),
    'meses', (SELECT coalesce(jsonb_object_agg(level, n), '{}') FROM (SELECT level, count(*) n FROM lv GROUP BY level) z),
    'sequencia', coalesce((SELECT max(n) FROM (SELECT count(*) n FROM (
        SELECT month, level, (extract(year FROM month)*12 + extract(month FROM month))::int - row_number() OVER (PARTITION BY level ORDER BY month)::int g FROM lv) a
        GROUP BY level, g) b), 0),
    'xp_ano', coalesce(my_xp, 0), 'ranking', rank_pos, 'total_alunos', rank_total,
    'top_pct', CASE WHEN coalesce(rank_total,0) > 0 THEN greatest(1, ceil(rank_pos * 100.0 / rank_total))::int END) INTO niveis;

  RETURN jsonb_build_object('ano', y, 'nome', nome, 'treinos', treinos, 'forca', forca, 'estilo', estilo,
    'cardio', cardio - 'dias', 'dieta', dieta - 'datas', 'corpo', corpo, 'constancia', const, 'niveis', niveis);
END $$;
REVOKE EXECUTE ON FUNCTION public.student_year_recap(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.student_year_recap(uuid, integer) TO authenticated, service_role;