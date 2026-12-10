CREATE TABLE public.exercise_ai_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  ai_nome_sugerido text NOT NULL DEFAULT '' CHECK (char_length(ai_nome_sugerido) <= 80),
  ai_descricao_visual text NOT NULL CHECK (char_length(ai_descricao_visual) BETWEEN 1 AND 300),
  nome_correto text NOT NULL CHECK (char_length(nome_correto) BETWEEN 1 AND 80),
  grupo_correto text NOT NULL DEFAULT '' CHECK (char_length(grupo_correto) <= 40),
  exercise_id uuid REFERENCES public.exercises(id) ON DELETE SET NULL
);
CREATE INDEX exercise_ai_corrections_created_idx ON public.exercise_ai_corrections (created_at DESC);
CREATE INDEX exercise_ai_corrections_exercise_idx ON public.exercise_ai_corrections (exercise_id);
GRANT SELECT, INSERT, DELETE ON public.exercise_ai_corrections TO authenticated;
GRANT ALL ON public.exercise_ai_corrections TO service_role;
ALTER TABLE public.exercise_ai_corrections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage exercise AI corrections" ON public.exercise_ai_corrections
  FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));

INSERT INTO public.exercise_ai_corrections (ai_nome_sugerido, ai_descricao_visual, nome_correto, grupo_correto, exercise_id)
VALUES ('', 'máquina articulada de anilhas em A, braços de alavanca com pegadas múltiplas, apoio de peito, pessoa em pé inclinada puxando as alças', 'REMADA CAVALINHO', 'DORSAL',
  (SELECT id FROM public.exercises WHERE nome = 'REMADA CAVALINHO' ORDER BY id LIMIT 1));