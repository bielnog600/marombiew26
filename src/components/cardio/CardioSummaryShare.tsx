import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPng } from 'html-to-image';
import { Share2, Download, X, HeartPulse, Flame } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import logoMarombiew from '@/assets/logo_marombiew.png';
import type { ShareStat } from '@/lib/cardioShare';

interface Props {
  /** 'cardio' (padrão) ou 'tabata': muda só os textos e a cor do selo. */
  kind?: 'cardio' | 'tabata';
  /** Tipo em destaque no selo: "ESTEIRA", "BIKE", "TABATA". */
  badge: string;
  /** Nome do protocolo. */
  title: string;
  durationSeconds: number;
  date?: Date;
  stats: ShareStat[];
  onClose: () => void;
}

const formatDuration = (totalSec: number) => {
  const t = Math.max(0, Math.round(totalSec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

const formatDateBR = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

/** Imagem 9:16 do cardio (ou TABATA) concluído, no padrão do resumo do TABATA/treino. */
export const CardioSummaryShare: React.FC<Props> = ({ kind = 'cardio', badge, title, durationSeconds, date, stats, onClose }) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [logoDataUrl, setLogoDataUrl] = useState<string>(logoMarombiew);
  const when = date && !Number.isNaN(date.getTime()) ? date : new Date();
  const isTabata = kind === 'tabata';
  const accent = isTabata ? '#FF4D2E' : '#FFC400';
  const label = isTabata ? 'TABATA' : 'Cardio';
  const slug = isTabata ? 'tabata' : 'cardio';
  const shown = stats.slice(0, 6);

  useEffect(() => {
    fetch(logoMarombiew)
      .then((r) => r.blob())
      .then((blob) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      }))
      .then(setLogoDataUrl)
      .catch(() => {});
  }, []);

  const generateImage = async (): Promise<Blob | null> => {
    if (!cardRef.current) return null;
    const imgs = Array.from(cardRef.current.querySelectorAll('img'));
    await Promise.all(imgs.map((img) => (img.complete && img.naturalWidth > 0
      ? img.decode().catch(() => undefined)
      : new Promise<void>((resolve) => { img.onload = () => resolve(); img.onerror = () => resolve(); }))));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    // Sempre 1080 px de largura (1080×1920), seja qual for a largura do aparelho.
    const width = cardRef.current.offsetWidth || 360;
    const opts = { cacheBust: true, pixelRatio: 1080 / width, backgroundColor: '#0F1115' };
    // Primeira passada aquece fontes/imagens no Safari; a segunda é a que vale.
    await toPng(cardRef.current, opts);
    const dataUrl = await toPng(cardRef.current, opts);
    return await (await fetch(dataUrl)).blob();
  };

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Imagem baixada!');
  };

  const run = async (share: boolean) => {
    setIsSharing(true);
    try {
      const blob = await generateImage();
      if (!blob) throw new Error('Falha ao gerar imagem');
      const file = new File([blob], `marombiew-${slug}-${Date.now()}.png`, { type: 'image/png' });
      if (share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Meu ${label} MAROMBIEW`,
          text: `Finalizei ${title} em ${formatDuration(durationSeconds)}! 🔥 @marombiew`,
        });
      } else {
        download(blob, file.name);
      }
    } catch (e) {
      // Fechar a folha de compartilhamento não é erro.
      if ((e as { name?: string } | null)?.name !== 'AbortError') {
        console.error(e);
        toast.error(share ? 'Erro ao compartilhar.' : 'Erro ao baixar.');
      }
    } finally {
      setIsSharing(false);
    }
  };

  // No body: dentro de um card com desfoque o "fixed" ficaria preso ao card.
  return createPortal(
    <div className="fixed inset-0 z-[200] bg-background flex flex-col animate-fade-in overflow-y-auto" data-testid="cardio-share">
      <button
        onClick={onClose}
        aria-label="Fechar resumo"
        className="absolute right-3 z-10 h-10 w-10 rounded-full bg-card/80 backdrop-blur border border-border flex items-center justify-center text-foreground hover:bg-card transition-colors"
        style={{ top: 'calc(env(safe-area-inset-top, 12px) + 12px)' }}
      >
        <X className="h-5 w-5" />
      </button>
      <div className="flex-1 p-4 flex flex-col items-center gap-6" style={{ paddingTop: 'calc(env(safe-area-inset-top, 16px) + 16px)' }}>
        <div className="text-center">
          <h2 className="text-2xl font-bold text-foreground">{label} concluído!</h2>
          <p className="text-sm text-muted-foreground mt-1">Compartilhe seu resultado</p>
        </div>

        <div className="w-full max-w-[360px]">
          <div
            ref={cardRef}
            data-testid="cardio-share-card"
            className="relative w-full overflow-hidden rounded-3xl"
            style={{ aspectRatio: '9/16', background: 'linear-gradient(160deg, #0F1115 0%, #171A21 50%, #0F1115 100%)' }}
          >
            <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full blur-3xl opacity-25" style={{ background: accent }} />
            <div className="absolute -bottom-32 -left-20 w-80 h-80 rounded-full blur-3xl opacity-15" style={{ background: '#FFC400' }} />
            <div
              className="absolute inset-0 opacity-[0.04]"
              style={{
                backgroundImage: 'linear-gradient(#FFC400 1px, transparent 1px), linear-gradient(90deg, #FFC400 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }}
            />

            <div className="relative h-full flex flex-col p-5">
              <div className="flex flex-col items-center gap-2 mt-5">
                <img src={logoDataUrl} alt="MAROMBIEW" className="h-16 w-auto object-contain" />
                <span
                  className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md flex items-center gap-1"
                  style={{ background: `${accent}26`, color: accent, border: `1px solid ${accent}59` }}
                >
                  {isTabata ? <Flame className="h-3 w-3" /> : <HeartPulse className="h-3 w-3" />} {badge}
                </span>
              </div>

              <div className="flex flex-col items-center text-center mt-4">
                <p className="text-[9px] uppercase tracking-[0.3em] mb-1" style={{ color: 'rgba(255,255,255,0.5)' }}>Tempo total</p>
                <div
                  className="font-mono font-black tabular-nums leading-none"
                  style={{ color: '#FFC400', fontSize: '56px', textShadow: '0 0 40px rgba(255,196,0,0.4)' }}
                >
                  {formatDuration(durationSeconds)}
                </div>
                <h1 className="text-lg font-black mt-3 leading-tight px-2 line-clamp-2" style={{ color: '#FFFFFF' }}>
                  {(title || label).replace(/\*+/g, '').trim().toUpperCase()}
                </h1>
                <div className="h-[2px] w-10 mt-2" style={{ background: accent }} />
              </div>

              <div className="flex-1 min-h-0 flex flex-col justify-center py-3">
                {shown.length > 0 && (
                  <div className={shown.length === 1 ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
                    {shown.map((s, i) => (
                      <div
                        key={s.label}
                        className={`rounded-xl px-2 py-2.5 flex flex-col items-center text-center${shown.length > 1 && shown.length % 2 === 1 && i === shown.length - 1 ? ' col-span-2' : ''}`}
                        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}
                      >
                        <span className="text-base font-black leading-tight" style={{ color: '#FFFFFF' }}>{s.value}</span>
                        <span className="text-[8px] uppercase tracking-widest mt-1" style={{ color: 'rgba(255,255,255,0.5)' }}>{s.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col items-center gap-1 mb-6">
                <p className="text-[9px] uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.45)' }}>{formatDateBR(when)}</p>
                <p className="text-sm font-black" style={{ color: '#FFC400' }}>@marombiew</p>
              </div>
            </div>
          </div>
        </div>

        <div className="w-full max-w-[360px] space-y-2">
          <Button onClick={() => void run(true)} disabled={isSharing} className="w-full h-12 rounded-xl bg-primary text-primary-foreground hover:opacity-90 font-bold gap-2">
            <Share2 className="h-5 w-5" />
            {isSharing ? 'Gerando...' : 'Compartilhar resultado'}
          </Button>
          <Button onClick={() => void run(false)} disabled={isSharing} variant="outline" className="w-full h-11 rounded-xl gap-2">
            <Download className="h-4 w-4" />
            Baixar imagem
          </Button>
          <Button onClick={onClose} variant="ghost" className="w-full h-11 rounded-xl gap-2 text-muted-foreground">
            <X className="h-4 w-4" />
            Fechar
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default CardioSummaryShare;
