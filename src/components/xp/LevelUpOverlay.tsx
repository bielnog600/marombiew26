import { useEffect } from 'react';
import { levelInfo } from '@/lib/xpLevels';

export default function LevelUpOverlay({ level, onClose }: { level: string; onClose: () => void }) {
  const l = levelInfo(level);
  useEffect(() => {
    const t = setTimeout(onClose, 3200);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div role="dialog" aria-label="Subiu de nível" onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 animate-in fade-in duration-300">
      <div className="flex flex-col items-center gap-3 animate-in zoom-in-50 duration-500">
        <span className="flex h-28 w-28 items-center justify-center rounded-full border-4 text-6xl animate-bounce"
          style={{ borderColor: l.color, background: `${l.color}33`, boxShadow: `0 0 60px ${l.color}88` }}>
          {l.emoji}
        </span>
        <p className="text-sm uppercase tracking-widest text-muted-foreground">Subiu de nível!</p>
        <p className="text-3xl font-extrabold" style={{ color: l.color }}>{l.label}</p>
      </div>
    </div>
  );
}
