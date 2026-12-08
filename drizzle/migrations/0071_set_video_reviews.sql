CREATE TABLE public.set_video_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  session_id uuid,
  exercise_set_log_id uuid,
  exercise_name text NOT NULL,
  exercise_key text NOT NULL,
  set_number integer NOT NULL DEFAULT 1,
  set_type text,
  load_kg numeric,
  reps integer,
  video_path text NOT NULL,
  duration_s numeric,
  mime text,
  size_bytes bigint,
  rep_marks jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'revisado', 'novo_video_pedido')),
  coach_comment text,
  coach_marks jsonb NOT NULL DEFAULT '[]'::jsonb,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  reviewed_at timestamptz,
  reviewed_by uuid,
  video_deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX set_video_reviews_status_idx ON public.set_video_reviews (status, created_at DESC);
CREATE INDEX set_video_reviews_student_idx ON public.set_video_reviews (student_id, created_at DESC);
CREATE INDEX set_video_reviews_session_idx ON public.set_video_reviews (session_id);
CREATE INDEX set_video_reviews_retention_idx ON public.set_video_reviews (reviewed_at) WHERE video_deleted_at IS NULL AND reviewed_at IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.set_video_reviews TO authenticated;
GRANT ALL ON public.set_video_reviews TO service_role;
ALTER TABLE public.set_video_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own or admin read set videos" ON public.set_video_reviews FOR SELECT TO authenticated
  USING (student_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Own insert set videos" ON public.set_video_reviews FOR INSERT TO authenticated
  WITH CHECK (
    student_id = (SELECT auth.uid())
    AND status = 'pendente'
    AND coach_comment IS NULL
    AND reviewed_at IS NULL
    AND video_path LIKE ((SELECT auth.uid())::text || '/%')
  );
CREATE POLICY "Own update pending set videos" ON public.set_video_reviews FOR UPDATE TO authenticated
  USING (student_id = (SELECT auth.uid()) AND status = 'pendente')
  WITH CHECK (student_id = (SELECT auth.uid()) AND status = 'pendente');
CREATE POLICY "Admin manage set videos" ON public.set_video_reviews FOR ALL TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.video_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  exercise_name text NOT NULL,
  exercise_key text NOT NULL,
  note text,
  requested_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  fulfilled_at timestamptz
);
CREATE INDEX video_requests_student_idx ON public.video_requests (student_id, created_at DESC);
CREATE UNIQUE INDEX video_requests_open_idx ON public.video_requests (student_id, exercise_key) WHERE fulfilled_at IS NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_requests TO authenticated;
GRANT ALL ON public.video_requests TO service_role;
ALTER TABLE public.video_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own or admin read video requests" ON public.video_requests FOR SELECT TO authenticated
  USING (student_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admin manage video requests" ON public.video_requests FOR ALL TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- O aluno só acerta reps/carga/ligação com a série do próprio vídeo pendente; o resto fica como estava.
CREATE OR REPLACE FUNCTION public.guard_set_video_student_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;
  NEW.id := OLD.id;
  NEW.student_id := OLD.student_id;
  NEW.session_id := OLD.session_id;
  NEW.exercise_name := OLD.exercise_name;
  NEW.exercise_key := OLD.exercise_key;
  NEW.set_number := OLD.set_number;
  NEW.set_type := OLD.set_type;
  NEW.video_path := OLD.video_path;
  NEW.duration_s := OLD.duration_s;
  NEW.mime := OLD.mime;
  NEW.size_bytes := OLD.size_bytes;
  NEW.rep_marks := OLD.rep_marks;
  NEW.status := OLD.status;
  NEW.coach_comment := OLD.coach_comment;
  NEW.coach_marks := OLD.coach_marks;
  NEW.tags := OLD.tags;
  NEW.reviewed_at := OLD.reviewed_at;
  NEW.reviewed_by := OLD.reviewed_by;
  NEW.video_deleted_at := OLD.video_deleted_at;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_set_video_student_update() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER set_video_reviews_student_guard BEFORE UPDATE ON public.set_video_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_set_video_student_update();

-- Vídeo enviado atende o pedido aberto do coach para aquele exercício.
CREATE OR REPLACE FUNCTION public.fulfill_video_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.video_requests
     SET fulfilled_at = now()
   WHERE student_id = NEW.student_id AND exercise_key = NEW.exercise_key AND fulfilled_at IS NULL;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.fulfill_video_request() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER set_video_reviews_fulfill_request AFTER INSERT ON public.set_video_reviews
  FOR EACH ROW EXECUTE FUNCTION public.fulfill_video_request();

-- Arquivos: o aluno só grava e lê a própria pasta; o admin lê tudo.
CREATE POLICY "set_videos_owner_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'set-videos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "set_videos_owner_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'set-videos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "set_videos_owner_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'set-videos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
  WITH CHECK (bucket_id = 'set-videos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "set_videos_admin_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'set-videos' AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));