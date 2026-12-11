import React, { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Pencil, Search, Check, Plus, Trash2, Upload, Download, X, ImageIcon, Loader2, Video, Layers, Crop, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import ExerciseVariationsDialog from '@/components/admin/ExerciseVariationsDialog';
import MuscleGroupPicker from '@/components/admin/MuscleGroupPicker';
import { normalizeVideoEmbed, streamVideoId } from '@/lib/exerciseVideoSrc';
import { ExerciseMediaEditor, type FinalizeOutcome } from '@/components/admin/exerciseMedia/ExerciseMediaEditor';
import { AiSuggestionNotice } from '@/components/admin/exerciseMedia/AiSuggestionNotice';
import { ExerciseNameNotice } from '@/components/admin/exerciseMedia/ExerciseNameNotice';
import { checkExerciseName, nameCheckHasNotice } from '@/lib/exerciseIdentify/nameFamily';
import { GymField } from '@/components/admin/exerciseMedia/GymField';
import { NO_GYM, canonicalGym, distinctGyms, matchesGymFilter, readLastGym, writeLastGym } from '@/lib/exerciseIdentify/gym';
import { useAuth } from '@/contexts/AuthContext';
import { useSearchParams } from 'react-router-dom';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { hintWorthShowing, planAiFill, type AiHint } from '@/lib/exerciseIdentify/suggestion';
import { aiTraceOf, correctionFor, type AiTrace } from '@/lib/exerciseIdentify/corrections';
import type { EditorSource, MediaPatch } from '@/lib/exerciseMedia/capture';
import { IdentifyExerciseDialog, type IdentifyUse } from '@/components/admin/exerciseMedia/IdentifyExerciseDialog';
import { MergeVideosDialog } from '@/components/admin/exerciseMedia/MergeVideosDialog';
import { MAX_EXERCISE_VIDEO_BYTES, uploadExerciseVideo } from '@/lib/exerciseMedia/streamUpload';
import { readExtraMuscleGroups } from '@/components/admin/MuscleGroupPicker';

const STANDARD_FIELDS = [
  'Banco',
  'Encosto',
  'Apoio dos pés',
  'Rolo',
  'Abertura',
  'Altura',
  'Pegada',
  'Observação',
] as const;

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024; // 5MB
const STORAGE_BUCKET = 'exercise-images';
const STORAGE_PUBLIC_PREFIX = `/storage/v1/object/public/${STORAGE_BUCKET}/`;

interface Exercise {
  id: string;
  nome: string;
  grupo_muscular: string;
  grupos_musculares: string[] | null;
  imagem_url: string | null;
  imagem_loop_url: string | null;
  video_embed: string | null;
  ajustes: string[] | null;
  /** Ginásio onde o vídeo foi gravado (lista livre, opcional). */
  ginasio: string | null;
}

type EditForm = {
  nome: string;
  /** Grupos selecionados na ordem em que foram escolhidos (o primeiro é o principal). */
  grupos: string[];
  imagem_url: string;
  /** Trecho em loop criado no editor de mídia ('' = sem loop). */
  imagem_loop_url: string;
  video_embed: string;
  /** Ginásio onde o vídeo foi gravado ('' = sem ginásio). */
  ginasio: string;
};

const emptyForm: EditForm = { nome: '', grupos: [], imagem_url: '', imagem_loop_url: '', video_embed: '', ginasio: '' };

interface MediaEditorState {
  /** Exercício já salvo (grava direto nele); null = exercício novo, ainda no formulário. */
  exerciseId: string | null;
  nome: string;
  source: EditorSource | null;
  loopUrl: string | null;
  /** `video_embed` do exercício quando o editor abriu (fora do formulário). */
  videoEmbed?: string | null;
}

/** Grupos do exercício: principal primeiro + adicionais, sem repetir. */
const allGroupsOf = (ex: { grupo_muscular: string; grupos_musculares: string[] | null }): string[] =>
  Array.from(new Set([ex.grupo_muscular, ...(ex.grupos_musculares ?? [])])).filter(Boolean);

const isInternalUrl = (url: string | null) => !!url && url.includes(STORAGE_PUBLIC_PREFIX);

const Exercicios: React.FC = () => {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const gymFilter = searchParams.get('ginasio') ?? '';
  const setGymFilter = (value: string) => setSearchParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set('ginasio', value); else next.delete('ginasio');
    return next;
  }, { replace: true });
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Exercise | null>(null);
  const [form, setForm] = useState<EditForm>(emptyForm);
  const [ajustes, setAjustes] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [bulkMigrating, setBulkMigrating] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [variationsOpen, setVariationsOpen] = useState(false);
  const [mediaEditor, setMediaEditor] = useState<MediaEditorState | null>(null);
  /** "Identificar com IA": exercício alvo (null = novo) e, vindo do editor, a captura do quadro do vídeo. */
  const [identify, setIdentify] = useState<{ exerciseId: string | null; nome: string; grabFrame: (() => Promise<Blob>) | null } | null>(null);
  /** "Juntar vídeos": exercício que vai receber o vídeo final (null = novo, ainda no formulário). */
  const [merge, setMerge] = useState<{ exerciseId: string | null; nome: string } | null>(null);
  /** Sugestão da IA vinda do "FINALIZAR" do editor de mídia, mostrada no formulário. */
  const [aiHint, setAiHint] = useState<AiHint<Exercise> | null>(null);
  /** O que a IA disse neste formulário aberto: ao salvar com outro nome, vira correção para ela aprender. */
  const aiTrace = useRef<AiTrace | null>(null);
  /** Embed do último vídeo juntado, para o editor já abrir sabendo que ele está no Cloudflare. */
  const mergedEmbed = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoFileRef = useRef<HTMLInputElement>(null);

  const { data: exercises = [], isLoading } = useQuery({
    queryKey: ['exercises-admin'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exercises')
        .select('id, nome, grupo_muscular, grupos_musculares, imagem_url, imagem_loop_url, video_embed, ajustes, ginasio')
        .order('nome');
      if (error) throw error;
      return (data ?? []) as Exercise[];
    },
  });

  const externalCount = exercises.filter((e) => e.imagem_url && !isInternalUrl(e.imagem_url)).length;

  const handleBulkMigrate = async () => {
    const targets = exercises.filter((e) => e.imagem_url && !isInternalUrl(e.imagem_url));
    if (targets.length === 0) {
      toast.info('Nenhuma URL externa para migrar.');
      return;
    }
    setBulkMigrating(true);
    setBulkProgress({ done: 0, total: targets.length });
    let ok = 0;
    let fail = 0;
    for (let i = 0; i < targets.length; i++) {
      const ex = targets[i];
      try {
        const { data, error } = await supabase.functions.invoke('migrate-exercise-image', {
          body: { url: ex.imagem_url },
        });
        if (error || data?.error || !data?.url) throw new Error(data?.error || error?.message || 'Falha');
        const { error: upErr } = await supabase.from('exercises').update({ imagem_url: data.url }).eq('id', ex.id);
        if (upErr) throw upErr;
        ok++;
      } catch (e) {
        fail++;
        console.error('Falha migração', ex.nome, e);
      }
      setBulkProgress({ done: i + 1, total: targets.length });
    }
    setBulkMigrating(false);
    qc.invalidateQueries({ queryKey: ['exercises-admin'] });
    toast.success(`Migração concluída: ${ok} ok, ${fail} falhas.`);
  };


  const saveMutation = useMutation({
    mutationFn: async () => {
      const ginasio = canonicalGym(form.ginasio, gyms);
      const payload = {
        nome: form.nome.trim(),
        ginasio,
        grupo_muscular: (form.grupos[0] ?? '').trim(),
        grupos_musculares: form.grupos,
        imagem_url: form.imagem_url.trim() || null,
        imagem_loop_url: form.imagem_loop_url.trim() || null,
        // Cloudflare Stream: sempre com autoplay, loop e muted (só acrescenta o que faltar).
        video_embed: normalizeVideoEmbed(form.video_embed) || null,
        ajustes,
      };
      if (!payload.nome || !payload.grupo_muscular) {
        throw new Error('Nome e pelo menos um grupo muscular são obrigatórios.');
      }
      let savedId: string | null = editing?.id ?? null;
      if (editing) {
        const { error } = await supabase.from('exercises').update(payload).eq('id', editing.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('exercises').insert(payload).select('id').single();
        if (error) throw error;
        savedId = data?.id ?? null;
      }
      // Nome salvo diferente do sugerido (ou IA sem certeza): guarda a correção. Nunca impede o salvar.
      const fix = correctionFor(aiTrace.current, { nome: payload.nome, grupo: payload.grupo_muscular, exerciseId: savedId });
      aiTrace.current = null;
      // Lembra o ginásio para o próximo "Novo exercício" (vazio também: o coach apagou de propósito).
      writeLastGym(user?.id, ginasio);
      if (fix) {
        const { error } = await supabase.from('exercise_ai_corrections').insert(fix);
        if (error) console.warn('Correção da IA não gravada:', error.message);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exercises-admin'] });
      toast.success(editing ? 'Exercício atualizado.' : 'Exercício criado.');
      closeDialog();
    },
    onError: (e: any) => toast.error(e?.message ?? 'Erro ao salvar.'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('exercises').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exercises-admin'] });
      toast.success('Exercício apagado.');
      setDeleting(null);
    },
    onError: (e: any) => toast.error(e?.message ?? 'Erro ao apagar.'),
  });

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error('Formato não suportado. Use JPG, PNG ou WEBP.');
      return;
    }
    if (file.size > MAX_SIZE) {
      toast.error('Imagem muito grande. Máximo 5MB.');
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
      const path = `exercises/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const { data: pub } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
      setForm((f) => ({ ...f, imagem_url: pub.publicUrl }));
      toast.success('Imagem enviada.');
    } catch (err: any) {
      toast.error(err?.message ?? 'Erro no upload.');
    } finally {
      setUploading(false);
    }
  };

  const handleMigrateUrl = async () => {
    const url = form.imagem_url.trim();
    if (!url) return;
    if (isInternalUrl(url)) {
      toast.info('Esta imagem já está no storage do projeto.');
      return;
    }
    setMigrating(true);
    try {
      const { data, error } = await supabase.functions.invoke('migrate-exercise-image', {
        body: { url },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.url) throw new Error('Resposta inválida.');
      setForm((f) => ({ ...f, imagem_url: data.url }));
      toast.success('Imagem migrada para o storage.');
    } catch (err: any) {
      toast.error(err?.message ?? 'Erro ao migrar imagem.');
    } finally {
      setMigrating(false);
    }
  };

  const handleRemoveImage = () => {
    setForm((f) => ({ ...f, imagem_url: '' }));
  };

  const handleVideoFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|mov|m4v|webm|mkv|avi|3gp|qt)$/i.test(file.name);
    if (!isVideo) {
      toast.error('Selecione um arquivo de vídeo.');
      return;
    }
    if (file.size > MAX_EXERCISE_VIDEO_BYTES) {
      toast.error('Vídeo muito grande. Máximo 500MB.');
      return;
    }

    // O editor de corte abre já com o arquivo; o envio do vídeo completo segue em paralelo.
    setMediaEditor({ exerciseId: editing?.id ?? null, nome: form.nome || file.name, source: { kind: 'file', file }, loopUrl: form.imagem_loop_url || null, videoEmbed: null });

    setVideoUploading(true);
    setVideoProgress(0);
    try {
      const embed = await uploadExerciseVideo(file, form.nome || file.name, setVideoProgress);
      setForm((f) => ({ ...f, video_embed: embed }));
      toast.success('Vídeo enviado. Pode levar alguns segundos para processar no Cloudflare.');
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message ?? 'Erro no upload do vídeo.');
    } finally {
      setVideoUploading(false);
      setVideoProgress(0);
    }
  };

  const openEdit = (ex: Exercise) => {
    setAiHint(null);
    aiTrace.current = null;
    setEditing(ex);
    setCreating(false);
    setForm({
      nome: ex.nome,
      grupos: allGroupsOf(ex),
      imagem_url: ex.imagem_url ?? '',
      imagem_loop_url: ex.imagem_loop_url ?? '',
      video_embed: ex.video_embed ?? '',
      ginasio: ex.ginasio ?? '',
    });
    setAjustes(ex.ajustes ?? []);
  };

  const openCreate = () => {
    setAiHint(null);
    aiTrace.current = null;
    setEditing(null);
    setCreating(true);
    // Já vem com o último ginásio salvo, para cadastrar vários vídeos seguidos do mesmo lugar.
    setForm({ ...emptyForm, ginasio: readLastGym(user?.id) });
    setAjustes([]);
  };

  const closeDialog = () => {
    setAiHint(null);
    aiTrace.current = null;
    setEditing(null);
    setCreating(false);
    setForm(emptyForm);
    setAjustes([]);
  };

  /** Abre o editor de corte com o vídeo que o exercício já tem (ou pedindo o arquivo). */
  const openMediaEditor = (target: { id: string | null; nome: string; video_embed: string | null; imagem_loop_url: string | null }) => {
    const id = streamVideoId(target.video_embed);
    setMediaEditor({ exerciseId: target.id, nome: target.nome, source: id ? { kind: 'stream', id } : null, loopUrl: target.imagem_loop_url, videoEmbed: target.video_embed });
  };

  const handleMediaChange = (patch: MediaPatch) => {
    if (dialogOpen) {
      setForm((f) => ({
        ...f,
        ...(patch.imagem_url !== undefined ? { imagem_url: patch.imagem_url ?? '' } : {}),
        ...(patch.imagem_loop_url !== undefined ? { imagem_loop_url: patch.imagem_loop_url ?? '' } : {}),
        ...(patch.video_embed !== undefined ? { video_embed: patch.video_embed ?? '' } : {}),
      }));
    }
    setMediaEditor((m) => (m ? {
      ...m,
      ...(patch.imagem_loop_url !== undefined ? { loopUrl: patch.imagem_loop_url } : {}),
      ...(patch.video_embed !== undefined ? { videoEmbed: patch.video_embed } : {}),
    } : m));
    qc.invalidateQueries({ queryKey: ['exercises-admin'] });
  };

  const dialogOpen = !!editing || creating;

  /** Nome já cadastrado enquanto digita (o exercício em edição não conta). */
  const debouncedNome = useDebouncedValue(form.nome, 300);
  const nameCheck = React.useMemo(
    () => checkExerciseName(dialogOpen ? debouncedNome : '', exercises, editing?.id ?? null),
    [debouncedNome, exercises, editing, dialogOpen],
  );
  /** Próximo número da família do "Já existe" que a IA encontrou. */
  const aiNextName = React.useMemo(
    () => (aiHint?.exact ? checkExerciseName(aiHint.exact.nome, exercises, editing?.id ?? null).next : null),
    [aiHint, exercises, editing],
  );

  /** Grupos que o app já usa: os dos exercícios + os criados no seletor. */
  const muscleGroups = React.useMemo(() => {
    const set = new Set<string>(readExtraMuscleGroups());
    for (const e of exercises) for (const g of allGroupsOf(e)) set.add(g);
    return [...set].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [exercises, identify]);

  /** Ginásios já usados nos exercícios (uma grafia por ginásio). */
  const gyms = React.useMemo(() => distinctGyms(exercises), [exercises]);

  /** "Usar" do resultado da IA: só preenche o formulário (o coach confere e salva). */
  const handleIdentifyUse = (value: IdentifyUse) => {
    const target = identify;
    const fill = (f: EditForm): EditForm => ({ ...f, nome: value.nome || f.nome, grupos: value.grupos.length ? value.grupos : f.grupos });
    if (!dialogOpen) {
      // Veio do "Editar mídia" da lista: abre o formulário daquele exercício já preenchido.
      const ex = target?.exerciseId ? exercises.find((e) => e.id === target.exerciseId) : null;
      if (ex) {
        openEdit(ex);
        setForm(fill);
      } else {
        openCreate();
        setForm(fill);
      }
    } else {
      setForm(fill);
    }
    aiTrace.current = aiTraceOf(value.ai);
    setIdentify(null);
    setMediaEditor(null);
    toast.success('Nome e grupos preenchidos. Confira e salve.');
  };

  /**
   * "FINALIZAR" do editor terminou (a mídia já está gravada): a sugestão da IA entra só nos campos
   * vazios do formulário; o que o coach já tem fica como está e a sugestão aparece ao lado.
   */
  const handleFinalized = async ({ exerciseId, ai }: FinalizeOutcome) => {
    if (ai === undefined) return; // passo da IA pulado
    const others = exercises.filter((e) => e.id !== exerciseId);
    if (dialogOpen) {
      const plan = planAiFill({ nome: form.nome, grupos: form.grupos }, ai, others);
      setForm((f) => ({ ...f, nome: plan.form.nome, grupos: plan.form.grupos }));
      setAiHint(hintWorthShowing(plan.hint) ? plan.hint : null);
      aiTrace.current = aiTraceOf(ai);
      return;
    }
    // Veio do "Editar mídia" da lista: exercício já existente, o nome nunca é trocado sozinho.
    const current = exercises.find((e) => e.id === exerciseId);
    if (!current) return;
    const plan = planAiFill({ nome: current.nome, grupos: allGroupsOf(current) }, ai, others);
    if (!plan.hint.nomeOffer && !plan.hint.gruposOffer) return;
    // Lê o exercício de novo: a mídia acabou de mudar e o formulário não pode abrir com a antiga.
    const { data } = await supabase
      .from('exercises')
      .select('id, nome, grupo_muscular, grupos_musculares, imagem_url, imagem_loop_url, video_embed, ajustes, ginasio')
      .eq('id', current.id)
      .maybeSingle();
    if (!data) return;
    openEdit(data as Exercise);
    setAiHint(plan.hint);
    aiTrace.current = aiTraceOf(ai);
  };

  /** "Já existe: X" → abre aquele exercício. */
  const handleOpenExisting = (id: string) => {
    const ex = exercises.find((e) => e.id === id);
    if (!ex) return;
    setIdentify(null);
    setMediaEditor(null);
    openEdit(ex);
  };

  /** Vídeo final do "Juntar vídeos": mesmo envio do cadastro (Cloudflare Stream) → video_embed. */
  const handleMergedSave = async (file: File, onProgress: (percent: number) => void) => {
    const target = merge;
    const embed = await uploadExerciseVideo(file, target?.nome || file.name, onProgress);
    if (target?.exerciseId) {
      const { error } = await supabase.from('exercises').update({ video_embed: embed || null }).eq('id', target.exerciseId);
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ['exercises-admin'] });
    }
    mergedEmbed.current = embed;
    if (dialogOpen && (editing?.id ?? null) === (target?.exerciseId ?? null)) setForm((f) => ({ ...f, video_embed: embed }));
    toast.success(target?.exerciseId ? 'Vídeo do exercício atualizado.' : 'Vídeo enviado. Salve o exercício para guardar.');
  };

  const handleMergedOpenEditor = (file: File) => {
    const target = merge;
    const ex = target?.exerciseId ? exercises.find((e) => e.id === target.exerciseId) : null;
    setMerge(null);
    setMediaEditor({
      exerciseId: target?.exerciseId ?? null,
      nome: target?.nome || file.name,
      source: { kind: 'file', file },
      loopUrl: (dialogOpen ? form.imagem_loop_url : ex?.imagem_loop_url) || null,
      videoEmbed: mergedEmbed.current,
    });
  };
  const filtered = exercises.filter(
    (e) =>
      matchesGymFilter(e.ginasio, gymFilter) &&
      (e.nome.toLowerCase().includes(search.toLowerCase()) ||
        allGroupsOf(e).some((g) => g.toLowerCase().includes(search.toLowerCase())))
  );

  const previewUrl = form.imagem_url.trim();
  const previewIsExternal = previewUrl && !isInternalUrl(previewUrl);

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Exercícios</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Gerencie a base de exercícios e os ajustes de máquina.
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {externalCount > 0 && (
              <Button
                variant="outline"
                onClick={handleBulkMigrate}
                disabled={bulkMigrating}
                className="gap-2"
              >
                {bulkMigrating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Migrando {bulkProgress.done}/{bulkProgress.total}
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    Migrar todas ({externalCount})
                  </>
                )}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => setVariationsOpen(true)}
              className="gap-2"
            >
              <Layers className="h-4 w-4" /> Variações
            </Button>
            <Button
              variant="outline"
              onClick={() => window.location.assign('/exercicios/metadados')}
              className="gap-2"
            >
              <Layers className="h-4 w-4" /> Metadados
            </Button>
            <Button
              onClick={() => window.location.assign('/exercicios/metadados/human-first')}
              className="gap-2 bg-yellow-400 text-black hover:bg-yellow-300"
            >
              <Layers className="h-4 w-4" /> Revisão humana
            </Button>
            <Button onClick={openCreate} className="gap-2">
              <Plus className="h-4 w-4" /> Novo exercício
            </Button>
          </div>
        </div>

        <ExerciseVariationsDialog open={variationsOpen} onOpenChange={setVariationsOpen} />

        <Card>
          <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por nome ou grupo muscular..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={gymFilter || 'todos'} onValueChange={(v) => setGymFilter(v === 'todos' ? '' : v)}>
              <SelectTrigger className="sm:w-56" aria-label="Filtrar por ginásio">
                <SelectValue placeholder="Ginásio" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Ginásio: todos</SelectItem>
                {gyms.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                <SelectItem value={NO_GYM}>Sem ginásio</SelectItem>
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Img</TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Grupo</TableHead>
                  <TableHead>Ajustes</TableHead>
                  <TableHead className="w-28 text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Carregando...</TableCell></TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Nenhum exercício encontrado.</TableCell></TableRow>
                ) : filtered.map((ex) => (
                  <TableRow key={ex.id}>
                    <TableCell>
                      {ex.imagem_url ? (
                        <img
                          src={ex.imagem_url}
                          alt={ex.nome}
                          className="h-10 w-10 rounded object-cover bg-muted"
                          loading="lazy"
                          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                        />
                      ) : (
                        <div className="h-10 w-10 rounded bg-muted flex items-center justify-center">
                          <ImageIcon className="h-4 w-4 text-muted-foreground" />
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-medium">
                      <div className="flex flex-wrap items-center gap-2">
                        {ex.nome}
                        {ex.ginasio && (
                          <Badge variant="outline" className="text-[10px] border-border text-foreground/80" data-testid="gym-badge">{ex.ginasio}</Badge>
                        )}
                        {ex.imagem_loop_url && (
                          <Badge variant="outline" className="text-[10px] border-primary/50 text-primary">LOOP</Badge>
                        )}
                        {ex.imagem_url && !isInternalUrl(ex.imagem_url) && (
                          <Badge variant="outline" className="text-[10px] border-amber-500/50 text-amber-500">
                            URL externa
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {allGroupsOf(ex).map((g, i) => (
                          <Badge key={g} variant={i === 0 ? 'secondary' : 'outline'}>{g}</Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(ex.ajustes ?? []).length === 0 ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          (ex.ajustes ?? []).map((a) => (
                            <Badge key={a} variant="outline" className="text-xs">{a}</Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Editar mídia"
                          aria-label={`Editar mídia de ${ex.nome}`}
                          onClick={() => openMediaEditor({ id: ex.id, nome: ex.nome, video_embed: ex.video_embed, imagem_loop_url: ex.imagem_loop_url })}
                        >
                          <Crop className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => openEdit(ex)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setDeleting(ex)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={(o) => !o && closeDialog()}>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="line-clamp-2">
                {editing ? editing.nome : 'Novo exercício'}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="nome">Nome</Label>
                    <button
                      type="button"
                      onClick={() => setIdentify({ exerciseId: editing?.id ?? null, nome: form.nome, grabFrame: null })}
                      className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Identificar com IA
                    </button>
                  </div>
                  <Input
                    id="nome"
                    value={form.nome}
                    onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                    placeholder="Ex: Supino reto"
                  />
                  {nameCheckHasNotice(nameCheck) && (
                    <ExerciseNameNotice
                      check={nameCheck}
                      onUseName={(nome) => setForm((f) => ({ ...f, nome }))}
                      onOpenExisting={handleOpenExisting}
                    />
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Grupo muscular</Label>
                  <MuscleGroupPicker
                    values={form.grupos}
                    onChange={(v) => setForm((f) => ({ ...f, grupos: v }))}
                    counts={exercises.reduce<Record<string, number>>((acc, e) => {
                      for (const g of new Set([e.grupo_muscular, ...(e.grupos_musculares ?? [])])) {
                        if (g) acc[g] = (acc[g] || 0) + 1;
                      }
                      return acc;
                    }, {})}
                    onGroupsChanged={() => qc.invalidateQueries({ queryKey: ['exercises-admin'] })}
                  />
                  <GymField value={form.ginasio} onChange={(v) => setForm((f) => ({ ...f, ginasio: v }))} gyms={gyms} />
                </div>
              </div>

              {aiHint && (
                <AiSuggestionNotice
                  hint={aiHint}
                  onUseName={(nome) => { setForm((f) => ({ ...f, nome })); setAiHint((h) => (h ? { ...h, nomeOffer: false } : h)); }}
                  onUseGroups={(grupos) => { setForm((f) => ({ ...f, grupos })); setAiHint((h) => (h ? { ...h, gruposOffer: false } : h)); }}
                  onOpenExisting={handleOpenExisting}
                  nextName={aiNextName}
                  onDismiss={() => setAiHint(null)}
                />
              )}

              {/* Imagem */}
              <div className="space-y-2">
                <Label>Imagem</Label>
                <div className="flex gap-3 items-start">
                  <div className="h-24 w-24 rounded-lg border bg-muted flex items-center justify-center overflow-hidden shrink-0">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Preview"
                        className="h-full w-full object-cover"
                        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                      />
                    ) : (
                      <ImageIcon className="h-8 w-8 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      className="hidden"
                      onChange={handleFileSelect}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => fileRef.current?.click()}
                        disabled={uploading}
                      >
                        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        {previewUrl ? 'Substituir' : 'Enviar imagem'}
                      </Button>
                      {previewUrl && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={handleRemoveImage}
                          className="text-destructive hover:text-destructive"
                        >
                          <X className="h-4 w-4" /> Remover
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">JPG, PNG ou WEBP — até 5MB.</p>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <Label htmlFor="imagem_url" className="text-xs text-muted-foreground">
                    Ou cole uma URL (será migrada para o storage do projeto)
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="imagem_url"
                      value={form.imagem_url}
                      onChange={(e) => setForm((f) => ({ ...f, imagem_url: e.target.value }))}
                      placeholder="https://..."
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleMigrateUrl}
                      disabled={migrating || !previewIsExternal}
                      title={previewIsExternal ? 'Baixar e salvar no storage' : 'URL já está no storage'}
                    >
                      {migrating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      Migrar
                    </Button>
                  </div>
                  {previewIsExternal && (
                    <p className="text-xs text-amber-500">
                      ⚠️ URL externa — clique em "Migrar" para hospedar no storage do projeto.
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="video">Vídeo (embed/iframe ou URL)</Label>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={videoFileRef}
                    type="file"
                    accept="video/*,video/mp4,video/quicktime,.mov,.mp4,.m4v,.webm"
                    className="hidden"
                    onChange={handleVideoFileSelect}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => videoFileRef.current?.click()}
                    disabled={videoUploading}
                    className="gap-2"
                  >
                    {videoUploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Enviando {videoProgress}%
                      </>
                    ) : (
                      <>
                        <Video className="h-4 w-4" />
                        Enviar vídeo (Cloudflare)
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-2"
                    onClick={() => openMediaEditor({ id: editing?.id ?? null, nome: form.nome, video_embed: form.video_embed, imagem_loop_url: form.imagem_loop_url || null })}
                  >
                    <Crop className="h-4 w-4" />
                    Editar mídia
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-2"
                    onClick={() => setMerge({ exerciseId: editing?.id ?? null, nome: form.nome })}
                  >
                    <Layers className="h-4 w-4" />
                    Juntar vídeos
                  </Button>
                  {form.video_embed && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setForm((f) => ({ ...f, video_embed: '' }))}
                      className="text-destructive hover:text-destructive"
                    >
                      <X className="h-4 w-4" /> Remover
                    </Button>
                  )}
                </div>
                <Textarea
                  id="video"
                  value={form.video_embed}
                  onChange={(e) => setForm((f) => ({ ...f, video_embed: e.target.value }))}
                  placeholder="<iframe ...></iframe> ou URL"
                  rows={3}
                />
                <p className="text-xs text-muted-foreground">
                  Faça upload direto pro Cloudflare Stream ou cole um embed/URL manualmente. MP4 até 500MB.
                </p>
              </div>

              <div>
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Ajustes da máquina</Label>
                <p className="text-xs text-muted-foreground mt-1 mb-3">
                  Selecione os tipos de ajuste disponíveis para este exercício.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {STANDARD_FIELDS.map((field) => {
                    const checked = ajustes.includes(field);
                    return (
                      <button
                        key={field}
                        type="button"
                        onClick={() =>
                          setAjustes((prev) =>
                            prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field]
                          )
                        }
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition ${
                          checked
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border bg-secondary/40 text-muted-foreground hover:bg-secondary/60'
                        }`}
                      >
                        <span className={`flex h-4 w-4 items-center justify-center rounded border ${checked ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40'}`}>
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <span className="font-medium">{field}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>Cancelar</Button>
              <Button
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || uploading || migrating || videoUploading}
              >
                {saveMutation.isPending ? 'Salvando...' : 'Salvar'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <ExerciseMediaEditor
          open={!!mediaEditor}
          onClose={() => setMediaEditor(null)}
          exerciseId={mediaEditor?.exerciseId}
          exerciseName={mediaEditor?.nome ?? ''}
          source={mediaEditor?.source ?? null}
          loopUrl={mediaEditor?.loopUrl}
          streamId={streamVideoId(dialogOpen ? form.video_embed : mediaEditor?.videoEmbed)}
          videoUploading={videoUploading}
          onChange={handleMediaChange}
          groups={muscleGroups}
          onFinished={handleFinalized}
          onMerge={() => mediaEditor && setMerge({ exerciseId: mediaEditor.exerciseId, nome: mediaEditor.nome })}
        />

        <IdentifyExerciseDialog
          open={!!identify}
          onClose={() => setIdentify(null)}
          exerciseName={identify?.nome}
          groups={muscleGroups}
          exercises={exercises}
          currentId={identify?.exerciseId}
          grabFrame={identify?.grabFrame}
          onUse={handleIdentifyUse}
          onOpenExisting={handleOpenExisting}
        />

        <MergeVideosDialog
          open={!!merge}
          onClose={() => setMerge(null)}
          exerciseName={merge?.nome ?? ''}
          onSave={handleMergedSave}
          onOpenEditor={handleMergedOpenEditor}
        />

        <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apagar exercício?</AlertDialogTitle>
              <AlertDialogDescription>
                Esta ação não pode ser desfeita. O exercício <strong>{deleting?.nome}</strong> será removido permanentemente.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => deleting && deleteMutation.mutate(deleting.id)}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? 'Apagando...' : 'Apagar'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AppLayout>
  );
};

export default Exercicios;
