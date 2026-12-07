import { levelInfo } from '@/lib/xpLevels';

export default function LevelBadge({ level, size = 'md' }: { level: string; size?: 'sm' | 'md' | 'lg' }) {
  const l = levelInfo(level);
  const dim = size === 'lg' ? 'h-16 w-16 text-3xl' : size === 'sm' ? 'h-7 w-7 text-sm' : 'h-11 w-11 text-xl';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border-2 ${dim}`}
      style={{ borderColor: l.color, background: `${l.color}22` }}
      aria-label={`Nível ${l.label}`}
    >
      {l.emoji}
    </span>
  );
}
