ALTER TABLE public.exercises ADD COLUMN IF NOT EXISTS ginasio text;
CREATE INDEX IF NOT EXISTS exercises_ginasio_idx ON public.exercises (ginasio);
COMMENT ON COLUMN public.exercises.ginasio IS 'Ginásio onde o vídeo do exercício foi gravado (lista livre, opcional).';