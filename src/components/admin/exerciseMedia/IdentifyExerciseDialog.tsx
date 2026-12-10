import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Camera, Film, ImagePlus, Loader2, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  MAX_IDENTIFY_IMAGES, findExistingExercise, identifyGroups, identifyUncertain,
  type ExistingExercise, type IdentifyResult,
} from '@/lib/exerciseIdentify/core';
import { compressImage, identifyExercise } from '@/lib/exerciseIdentify/client';

const YELLOW = '#F5C400';
const AMBER = '#FF9F1C';
const anton: React.CSSProperties = { fontFamily: "'Anton', 'Inter', sans-serif", letterSpacing: '0.02em' };
const CONFIDENCE: Record<IdentifyResult['confianca'], { label: string; color: string }> = {
  alta: { label: 'Confiança alta', color: YELLOW },
  media: { label: 'Confiança média', color: AMBER },
  baixa: { label: 'Confiança baixa', color: '#FF7A7A' },
};

export interface IdentifyUse { nome: string; grupos: string[]; /** Resposta da IA que gerou a sugestão (para aprender com a correção). */ ai?: IdentifyResult | null }

export interface IdentifyExerciseDialogProps {
  open: boolean;
  onClose: () => void;
  exerciseName?: string;
  /** Lista de grupos musculares que o app já usa. */
  groups: string[];
  exercises: ExistingExercise[];
  /** Exercício em edição: não conta como "já existe". */
  currentId?: string | null;
  /**
   * Captura a imagem escolhida do vídeo (só no editor de mídia): o quadro atual ou a capa escolhida.
   * Com ela, a janela já abre com a imagem 1 e identifica na hora, sem passos extras.
   */
  grabFrame?: (() => Promise<Blob>) | null;
  /** Preenche o formulário. Nada é salvo aqui. */
  onUse: (value: IdentifyUse) => void;
  onOpenExisting: (id: string) => void;
}

export function IdentifyExerciseDialog({ open, onClose, exerciseName, groups, exercises, currentId, grabFrame, onUse, onOpenExisting }: IdentifyExerciseDialogProps) {
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState<null | 'image' | 'ai'>(null);
  const [result, setResult] = useState<IdentifyResult | null>(null);
  const [failed, setFailed] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** Já houve uma tentativa nesta abertura: o botão vira "Identificar de novo". */
  const [tried, setTried] = useState(false);
  /** Cada abertura tem um número: o que chegar de uma abertura antiga é descartado. */
  const session = useRef(0);

  useEffect(() => {
    session.current += 1;
    setImages([]); setResult(null); setFailed(false); setBusy(null); setTried(false);
    if (!open || !grabFrame) return;
    // Aberto pelo editor de mídia: a imagem do vídeo entra sozinha e a identificação começa na hora.
    const mine = session.current;
    setBusy('ai');
    (async () => {
      let first: string;
      try {
        first = await compressImage(await grabFrame());
      } catch (e) {
        if (session.current !== mine) return;
        setBusy(null);
        toast.error((e as Error)?.message || 'Não consegui capturar o quadro do vídeo. Envie uma foto.');
        return;
      }
      if (session.current !== mine) return;
      setImages([first]);
      await identify([first], mine);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, grabFrame]);

  const others = useMemo(() => exercises.filter((e) => e.id !== currentId), [exercises, currentId]);
  const full = images.length >= MAX_IDENTIFY_IMAGES;

  const addBlobs = async (blobs: Blob[]) => {
    const room = MAX_IDENTIFY_IMAGES - images.length;
    if (room <= 0 || blobs.length === 0) return;
    if (blobs.length > room) toast.info(`No máximo ${MAX_IDENTIFY_IMAGES} imagens.`);
    setBusy('image');
    try {
      const urls: string[] = [];
      for (const blob of blobs.slice(0, room)) urls.push(await compressImage(blob));
      setImages((prev) => [...prev, ...urls].slice(0, MAX_IDENTIFY_IMAGES));
      setResult(null);
      setFailed(false);
    } catch (e) {
      toast.error((e as Error)?.message || 'Não consegui abrir esta imagem.');
    } finally {
      setBusy(null);
    }
  };
  const onFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    e.target.value = '';
    void addBlobs(files);
  };
  const addFrame = async () => {
    if (!grabFrame) return;
    try { await addBlobs([await grabFrame()]); } catch (e) { toast.error((e as Error)?.message || 'Não consegui capturar o quadro do vídeo.'); }
  };

  const identify = async (list: string[], mine: number) => {
    setBusy('ai');
    setResult(null);
    setFailed(false);
    setTried(true);
    try {
      const r = await identifyExercise(list, groups);
      if (session.current !== mine) return;
      if (r) setResult(r); else setFailed(true);
    } catch (e) {
      if (session.current === mine) toast.error((e as Error)?.message || 'Não consegui falar com a IA.');
    } finally {
      if (session.current === mine) setBusy(null);
    }
  };
  const run = () => { if (images.length && !busy) void identify(images, session.current); };

  const uncertain = failed || (result ? identifyUncertain(result) : false);
  const options = result ? [result.nome_exercicio, ...result.sugestoes].filter(Boolean) : [];
  const grupos = result ? identifyGroups(result) : [];
  const use = (nome: string) => { onUse({ nome, grupos, ai: result }); onClose(); };
  const btn = 'flex h-11 items-center gap-2 rounded-lg border border-[#2B2F37] bg-[#111318] px-3 text-xs font-semibold text-white/85 hover:text-white disabled:opacity-40';

  const existingFor = (nome: string) => {
    const match = findExistingExercise(nome, others);
    if (!match.exact && match.similar.length === 0) return null;
    return (
      <div className="mt-2 space-y-1.5" data-testid="identify-existing">
        {match.exact && (
          <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: `${AMBER}66`, background: `${AMBER}14` }}>
            <p className="min-w-0 text-xs text-[#FFB95A]">Já existe: <strong className="font-bold text-white">{match.exact.nome}</strong></p>
            <button type="button" onClick={() => onOpenExisting(match.exact!.id)} className="h-9 shrink-0 rounded-md border border-[#FF9F1C]/60 px-3 text-xs font-bold text-[#FFB95A]">Abrir</button>
          </div>
        )}
        {match.similar.map((ex) => (
          <div key={ex.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#23262D] px-3 py-2">
            <p className="min-w-0 truncate text-xs text-white/60">Parecido: <span className="text-white">{ex.nome}</span></p>
            <button type="button" onClick={() => onOpenExisting(ex.id)} className="h-9 shrink-0 rounded-md border border-[#2B2F37] px-3 text-xs font-semibold text-white/80">Abrir</button>
          </div>
        ))}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94dvh] w-[min(560px,96vw)] max-w-none gap-0 overflow-y-auto border-[#23262D] bg-[#0B0D10] p-0 text-white">
        <div className="border-b border-[#23262D] px-4 py-3 pr-12 md:px-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: YELLOW }}>Identificar com IA</p>
          <DialogTitle className="truncate text-2xl font-normal uppercase leading-tight" style={anton}>{exerciseName || 'Novo exercício'}</DialogTitle>
          <DialogDescription className="sr-only">Envie até 3 imagens da máquina ou da execução para a IA sugerir nome e grupos musculares.</DialogDescription>
        </div>

        <div className="space-y-4 p-4 md:p-6">
          <div>
            <p className="mb-2 text-xs text-white/60">
              {grabFrame ? `A imagem 1 veio do vídeo. Pode juntar mais fotos (até ${MAX_IDENTIFY_IMAGES}) e identificar de novo.` : `Até ${MAX_IDENTIFY_IMAGES} imagens: a máquina e, se quiser, alguém executando.`}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {Array.from({ length: MAX_IDENTIFY_IMAGES }).map((_, i) => (
                <div key={i} className="relative aspect-square overflow-hidden rounded-xl border border-[#23262D] bg-[#111318]">
                  {images[i] ? (
                    <>
                      <img src={images[i]} alt={`Imagem ${i + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        aria-label={`Remover imagem ${i + 1}`}
                        disabled={!!busy}
                        onClick={() => { setImages((prev) => prev.filter((_, j) => j !== i)); setResult(null); setFailed(false); }}
                        className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <div className="flex h-full items-center justify-center text-white/25"><ImagePlus className="h-6 w-6" /></div>
                  )}
                </div>
              ))}
            </div>
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFiles} />
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={onFiles} />
            <div className="mt-3 flex flex-wrap gap-2">
              {grabFrame && (
                <button type="button" className={btn} disabled={!!busy || full} onClick={addFrame}><Film className="h-4 w-4" /> Usar quadro do vídeo</button>
              )}
              <button type="button" className={btn} disabled={!!busy || full} onClick={() => cameraRef.current?.click()}><Camera className="h-4 w-4" /> Tirar foto</button>
              <button type="button" className={btn} disabled={!!busy || full} onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4" /> Enviar foto</button>
            </div>
          </div>

          <button
            type="button"
            onClick={run}
            disabled={!images.length || !!busy}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-bold text-black disabled:opacity-50"
            style={{ ...anton, background: YELLOW }}
          >
            {busy === 'ai' ? <><Loader2 className="h-5 w-5 animate-spin" /> IDENTIFICANDO…</> : <><Sparkles className="h-5 w-5" /> {tried ? 'IDENTIFICAR DE NOVO' : 'IDENTIFICAR'}</>}
          </button>

          {uncertain && (
            <div className="space-y-3 rounded-2xl border p-4" style={{ borderColor: `${AMBER}66`, background: `${AMBER}10` }} data-testid="identify-uncertain">
              <p className="text-sm font-bold text-[#FFB95A]">Não consegui identificar com certeza</p>
              {result?.observacao && <p className="text-xs text-white/70">{result.observacao}</p>}
              {options.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/50">Sugestões possíveis</p>
                  {options.map((nome) => (
                    <div key={nome}>
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#23262D] bg-[#0B0D10] px-3 py-2">
                        <p className="min-w-0 truncate text-sm uppercase" style={anton}>{nome}</p>
                        <button type="button" onClick={() => use(nome)} className="h-9 shrink-0 rounded-md px-3 text-xs font-bold text-black" style={{ background: YELLOW }}>Usar</button>
                      </div>
                      {existingFor(nome)}
                    </div>
                  ))}
                  {grupos.length > 0 && <p className="text-xs text-white/50">Grupos sugeridos: {grupos.join(', ')}</p>}
                </div>
              ) : (
                <p className="text-xs text-white/60">Tente outra foto, mais de perto ou de outro ângulo.</p>
              )}
            </div>
          )}

          {result && !uncertain && (
            <div className="space-y-3 rounded-2xl border border-[#23262D] bg-[#111318] p-4" data-testid="identify-result">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/50">Nome sugerido</p>
                  <p className="break-words text-2xl uppercase leading-tight" style={anton}>{result.nome_exercicio}</p>
                </div>
                <span className="shrink-0 rounded px-2 py-1 font-mono text-[10px] font-bold uppercase" style={{ color: CONFIDENCE[result.confianca].color, border: `1px solid ${CONFIDENCE[result.confianca].color}66` }}>
                  {CONFIDENCE[result.confianca].label}
                </span>
              </div>
              {existingFor(result.nome_exercicio)}
              <dl className="space-y-2 text-sm">
                {(result.nome_maquina || result.marca) && (
                  <div><dt className="text-[11px] uppercase tracking-wider text-white/45">Máquina</dt><dd>{[result.nome_maquina, result.marca && `(${result.marca})`].filter(Boolean).join(' ')}</dd></div>
                )}
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-white/45">Grupo principal</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {grupos.length === 0 && <span className="text-white/50">Nenhum grupo da lista do app</span>}
                    {grupos.map((g, i) => (
                      <span key={g} className="rounded px-2 py-0.5 text-xs font-bold" style={i === 0 ? { background: YELLOW, color: '#000' } : { border: '1px solid #2B2F37', color: 'rgba(255,255,255,.8)' }}>{g}</span>
                    ))}
                  </dd>
                </div>
                {result.musculos && <div><dt className="text-[11px] uppercase tracking-wider text-white/45">Músculos ativados</dt><dd className="text-white/80">{result.musculos}</dd></div>}
                {result.variacoes.length > 0 && <div><dt className="text-[11px] uppercase tracking-wider text-white/45">Pegada / posição</dt><dd className="text-white/80">{result.variacoes.join(' · ')}</dd></div>}
                {result.observacao && <div><dt className="text-[11px] uppercase tracking-wider text-white/45">Observação</dt><dd className="text-[#FFB95A]">{result.observacao}</dd></div>}
              </dl>
              {result.grupos_secundarios.length > 0 && (
                <details className="text-sm text-foreground">
                  <summary className="cursor-pointer text-xs font-semibold text-primary">ver detalhes</summary>
                  <p className="pt-2">Também trabalha: {result.grupos_secundarios.join(', ')}</p>
                </details>
              )}
              <button type="button" onClick={() => use(result.nome_exercicio)} className="flex h-12 w-full items-center justify-center rounded-xl text-sm font-bold text-black" style={{ ...anton, background: YELLOW }}>
                USAR
              </button>
              {result.sugestoes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-white/50">
                  Outros nomes:
                  {result.sugestoes.map((s) => (
                    <button key={s} type="button" onClick={() => use(s)} className="rounded border border-[#2B2F37] px-2 py-1 font-semibold text-white/80 hover:text-white">{s}</button>
                  ))}
                </div>
              )}
              <p className="text-xs text-white/50">"Usar" só preenche o nome e os grupos no formulário. Confira e salve.</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default IdentifyExerciseDialog;
