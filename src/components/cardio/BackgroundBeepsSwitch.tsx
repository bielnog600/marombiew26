import React from 'react';
import { Switch } from '@/components/ui/switch';
import { BG_BEEPS_HINT, BG_BEEPS_LABEL } from '@/lib/backgroundBeepTrack';
import { cn } from '@/lib/utils';

type Props = { checked: boolean; onChange: (on: boolean) => void; className?: string };

/** "Bipes com o app minimizado" (padrão ligado) — usado no cardio e no TABATA. */
const BackgroundBeepsSwitch: React.FC<Props> = ({ checked, onChange, className }) => (
  <label
    className={cn('flex w-full items-center gap-3 rounded-2xl border border-tabata-border bg-tabata-panel px-3 py-2.5 text-left', className)}
    data-testid="bg-beeps-switch"
  >
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-bold leading-tight">{BG_BEEPS_LABEL}</span>
      <span className="mt-0.5 block text-[11px] leading-tight text-tabata-soft">{BG_BEEPS_HINT}</span>
    </span>
    <Switch checked={checked} onCheckedChange={onChange} aria-label={BG_BEEPS_LABEL} />
  </label>
);

export default BackgroundBeepsSwitch;
