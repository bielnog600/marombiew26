import type { CyclingPlan } from './types';
import { WEEKDAY_SHORT } from './periodize';

/** Tipo em `ai_plans` da periodização de ciclismo (conteudo_json = CyclingPlan). */
export const CYCLING_TIPO = 'ciclismo';

export function isCyclingPlan(v: unknown): v is CyclingPlan {
  const p = v as CyclingPlan | null;
  return !!p && p.version === 1 && !!p.athlete && Array.isArray(p.weeks);
}

/** Resumo em texto (para leitura e históricos). */
export function cyclingPlanMarkdown(plan: CyclingPlan): string {
  const a = plan.athlete;
  const head = [
    `**Periodização de ciclismo** — ${plan.weeks.length} semanas a partir de ${plan.startDate}`,
    `FTP ${a.ftp ?? '—'} W · FC limiar ${a.lthr ?? '—'} · ${a.hoursPerWeek} h/semana`,
    plan.events.length ? `Provas: ${plan.events.map((e) => `${e.priority} ${e.name} (${e.date})`).join(' · ')}` : '',
  ].filter(Boolean).join('\n');
  const rows = plan.weeks.map((w) => `| ${w.index} | ${w.start} | ${w.phaseLabel} | ${w.hours} h | ${w.tss} | ${w.sessions.map((s) => `${WEEKDAY_SHORT[s.day]} ${s.title}`).join('; ')} |`);
  return `${head}\n\n| Sem. | Início | Fase | Horas | TSS | Sessões |\n|---|---|---|---|---|---|\n${rows.join('\n')}`;
}
