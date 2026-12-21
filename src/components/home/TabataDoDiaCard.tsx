import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { ChevronRight, Flame, Play } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { TabataChoice } from '@/lib/tabataRules';
import { useNavigate } from 'react-router-dom';
import { parseTabata } from '@/lib/tabataParser';
import { fetchExerciseImageByNames, getCachedExerciseImage, TABATA_FALLBACK_IMAGES } from '@/lib/homeHeroImages';
import workoutHero from '@/assets/workout-hero.jpg';

interface TabataDoDiaCardProps {
  conteudo: string;
  /** Plano aberto (a sessão concluída fica ligada a ele). */
  planId?: string | null;
  /** Todos os TABATAs do aluno: com mais de um, o card abre a escolha (igual ao cardio). */
  options?: TabataChoice<{ id: string; titulo: string | null; created_at: string; conteudo: string | null }>[];
}

const TabataDoDiaCard: React.FC<TabataDoDiaCardProps> = ({ conteudo, planId = null, options = [] }) => {
  const navigate = useNavigate();
  const [choosing, setChoosing] = useState(false);
  const choices = options.filter((o) => !!o.plan.conteudo && parseTabata(o.plan.conteudo).blocks.length > 0);
  const start = (content: string, id: string | null) => navigate('/tabata-execucao', { state: { tabata: parseTabata(content), planId: id } });
  const parsed = parseTabata(conteudo);
  const [heroImage, setHeroImage] = useState<string | null>(null);

  const firstExercises = parsed.blocks
    .flatMap((b) => b.exercises.map((e: any) => (typeof e === 'string' ? e : e?.name || e?.nome || '')))
    .filter(Boolean)
    .slice(0, 3);
  const candidatesKey = firstExercises.join('|');

  useEffect(() => {
    let cancelled = false;
    const candidates = [...candidatesKey.split('|').filter(Boolean), ...TABATA_FALLBACK_IMAGES];
    const cached = getCachedExerciseImage(candidates);
    if (cached) setHeroImage(cached);
    fetchExerciseImageByNames(candidates).then((url) => {
      if (!cancelled) setHeroImage(url);
    });
    return () => { cancelled = true; };
  }, [candidatesKey]);

  if (!parsed.blocks.length) return null;

  const totalExercises = parsed.blocks.reduce((sum, b) => sum + b.exercises.length, 0);
  const isAdapted = /adaptado/i.test(parsed.type);
  const isIntense = /intenso/i.test(parsed.type);

  const intensityChip = isAdapted
    ? { label: 'ADAPTADO', cls: 'bg-green-500/20 text-green-400 border-green-500/40' }
    : isIntense
    ? { label: 'INTENSO', cls: 'bg-red-500/20 text-red-400 border-red-500/40' }
    : { label: parsed.type?.toUpperCase() || 'MODERADO', cls: 'bg-orange-500/20 text-orange-400 border-orange-500/40' };

  return (
    <Card
      className="glass-card-solid overflow-hidden cursor-pointer group border-primary/20"
      data-testid="home-tabata-card"
      onClick={() => (choices.length > 1 ? setChoosing(true) : navigate('/tabata-execucao', { state: { tabata: parsed, planId } }))}
    >
      <div className="hero-card-media h-40">
        <img
          src={heroImage || workoutHero}
          alt="TABATA do dia"
          loading="eager"
          decoding="async"
          className="hero-card-img"
        />
        <div className="hero-card-gradient absolute inset-0 bg-gradient-to-t from-card via-card/70 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-4 flex items-end gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <Flame className="h-3.5 w-3.5 text-red-400 shrink-0" />
              <p className="text-[10px] uppercase tracking-widest text-primary font-bold">{choices.length > 1 ? `${choices.length} TABATAs` : 'TABATA do Dia'}</p>
              <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${intensityChip.cls}`}>
                {intensityChip.label}
              </span>
            </div>
            <h3 className="text-sm font-bold uppercase truncate">{parsed.title || 'Treino TABATA'}</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {choices.length > 1 ? 'Toque para escolher qual fazer' : `${parsed.duration || `${parsed.blocks.length} blocos`} • ${totalExercises} exercícios`}
            </p>
          </div>
          <div className="h-10 w-10 rounded-full bg-primary flex items-center justify-center shadow-lg shrink-0 group-hover:scale-110 transition-transform">
            <Play className="h-4 w-4 text-primary-foreground ml-0.5" />
          </div>
        </div>
      </div>
      {choices.length > 1 && (
        <Dialog open={choosing} onOpenChange={setChoosing}>
          <DialogContent className="max-w-md" onClick={(e) => e.stopPropagation()} data-testid="tabata-choice">
            <DialogHeader>
              <DialogTitle>Qual TABATA hoje?</DialogTitle>
              <DialogDescription>Escolha o TABATA que você vai fazer.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              {choices.map((o) => {
                const t = parseTabata(o.plan.conteudo!);
                const n = t.blocks.reduce((sum, b) => sum + b.exercises.length, 0);
                return (
                  <button key={o.plan.id} type="button" onClick={() => { setChoosing(false); start(o.plan.conteudo!, o.plan.id); }}
                    className="flex w-full items-center gap-3 rounded-xl border border-border bg-secondary/40 px-3 py-3 text-left active:bg-primary/10">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {o.day && (
                          <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${o.isToday ? 'border-primary/50 bg-primary/15 text-primary' : 'border-border bg-secondary/80'}`}>
                            {o.isToday ? `Hoje · ${o.day}` : o.day}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-sm font-bold uppercase">{t.title || 'TABATA'}</p>
                      <p className="text-[11px] text-muted-foreground">{t.duration || `${t.blocks.length} blocos`} • {n} exercícios</p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
};

export default TabataDoDiaCard;
