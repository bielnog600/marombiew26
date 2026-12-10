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
 * Com "reduzir movimento" ligado ou se o vídeo falhar, fica só a capa. Fora da tela o vídeo pausa.
 */
export function ExerciseLoopMedia({ loopUrl, imageUrl, alt, className, imgProps }: ExerciseLoopMediaProps) {
  const reduced = useReducedMotion();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const showVideo = !!loopUrl && !reduced && failedUrl !== loopUrl;

  useEffect(() => {
    const video = ref.current;
    if (!showVideo || !video) return;
    video.muted = true;
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) video.play()?.catch(() => {});
      else video.pause();
    }, { threshold: 0.1 });
    io.observe(video);
    return () => io.disconnect();
  }, [showVideo, loopUrl]);

  if (showVideo) {
    return (
      <video
        ref={ref}
        key={loopUrl!}
        src={loopUrl!}
        poster={imageUrl || undefined}
        aria-label={alt}
        autoPlay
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
