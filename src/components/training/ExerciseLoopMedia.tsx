import React, { useEffect, useRef, useState } from 'react';

const REDUCED = '(prefers-reduced-motion: reduce)';

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(REDUCED).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(REDUCED);
    if (!mq?.addEventListener) return;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

export interface ExerciseLoopMediaProps {
  /** Trecho em loop do exercício (`exercises.imagem_loop_url`). */
  loopUrl?: string | null;
  /** Foto de capa (`exercises.imagem_url`). */
  imageUrl?: string | null;
  alt: string;
  className?: string;
  imgProps?: React.ImgHTMLAttributes<HTMLImageElement>;
}

/**
 * Imagem grande do exercício: toca o loop (sem som) quando existe; senão mostra a foto.
 * Com "reduzir movimento" ligado ou se o vídeo falhar, fica só a capa. O arquivo só começa a ser
 * pedido quando o card entra na tela (antes disso é só a capa) e fora da tela o vídeo pausa.
 */
export function ExerciseLoopMedia({ loopUrl, imageUrl, alt, className, imgProps }: ExerciseLoopMediaProps) {
  const reduced = useReducedMotion();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const showVideo = !!loopUrl && !reduced && failedUrl !== loopUrl;
  const canObserve = typeof IntersectionObserver !== 'undefined';
  /** Na tela agora (toca) e já esteve na tela (só então o arquivo começa a ser pedido). */
  const [visible, setVisible] = useState(!canObserve);
  const [loaded, setLoaded] = useState(!canObserve);

  useEffect(() => {
    const video = ref.current;
    if (!showVideo || !video || !canObserve) return;
    const io = new IntersectionObserver(([entry]) => {
      const on = !!entry?.isIntersecting;
      setVisible(on);
      if (on) setLoaded(true);
    }, { threshold: 0.1 });
    io.observe(video);
    return () => io.disconnect();
  }, [showVideo, loopUrl, canObserve]);

  useEffect(() => {
    const video = ref.current;
    if (!showVideo || !video || !loaded) return;
    video.muted = true;
    if (visible) video.play()?.catch(() => {});
    else video.pause();
  }, [showVideo, visible, loaded, loopUrl]);

  if (showVideo) {
    return (
      <video
        ref={ref}
        key={loopUrl!}
        src={loaded ? loopUrl! : undefined}
        poster={imageUrl || undefined}
        aria-label={alt}
        autoPlay={loaded && visible}
        muted
        loop
        playsInline
        preload="metadata"
        disablePictureInPicture
        className={className}
        onError={() => setFailedUrl(loopUrl!)}
      />
    );
  }
  if (!imageUrl) return null;
  return <img src={imageUrl} alt={alt} loading="lazy" decoding="async" className={className} {...imgProps} />;
}

export default ExerciseLoopMedia;
