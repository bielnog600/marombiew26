import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { pendingSetVideoCount } from '@/lib/setVideo/api';

export const SET_VIDEOS_CHANGED = 'set-videos-changed';

/** Quantos vídeos de série esperam revisão (contador do menu do admin). */
export function usePendingSetVideos(enabled: boolean): number {
  const [count, setCount] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => {
    if (!enabled) { setCount(0); return; }
    let alive = true;
    const load = () => { pendingSetVideoCount().then((n) => { if (alive) setCount(n); }).catch(() => {}); };
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener(SET_VIDEOS_CHANGED, load);
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; window.removeEventListener(SET_VIDEOS_CHANGED, load); document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled, pathname]);
  return count;
}
