import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ExerciseLoopMedia } from '@/components/training/ExerciseLoopMedia';
import { ExerciseMediaFrame } from '@/components/training/ExerciseMediaFrame';

const LOOP = 'https://x.supabase.co/storage/v1/object/public/exercise-images/loops/a.mp4';
const COVER = 'https://x.supabase.co/storage/v1/object/public/exercise-images/exercises/a.jpg';
const originalMatchMedia = window.matchMedia;
const setReducedMotion = (on: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes('prefers-reduced-motion'),
    media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
};

afterEach(() => { cleanup(); window.matchMedia = originalMatchMedia; });

describe('imagem grande do exercício', () => {
  it('com loop: <video> em loop, sem som, com a capa de poster', () => {
    const { container } = render(<ExerciseLoopMedia loopUrl={LOOP} imageUrl={COVER} alt="Supino" />);
    const video = container.querySelector('video')!;
    expect(video).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    expect(video.getAttribute('src')).toBe(LOOP);
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.autoplay).toBe(true);
    expect(video.hasAttribute('playsinline')).toBe(true);
    expect(video.getAttribute('preload')).toBe('metadata');
    expect(video.getAttribute('poster')).toBe(COVER);
  });
  it('sem loop: <img> como antes', () => {
    const { container } = render(<ExerciseLoopMedia loopUrl={null} imageUrl={COVER} alt="Supino" />);
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('img')!.getAttribute('src')).toBe(COVER);
  });
  it('reduzir movimento: só a capa', () => {
    setReducedMotion(true);
    const { container } = render(<ExerciseLoopMedia loopUrl={LOOP} imageUrl={COVER} alt="Supino" />);
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('img')!.getAttribute('src')).toBe(COVER);
  });
  it('card do Modo Treino: vídeo completo tem prioridade; sem ele, o loop', () => {
    const embed = 'https://customer-abc.cloudflarestream.com/0c9d0d80da0d793ba764cd48ae9f3cbd/iframe';
    const full = render(<ExerciseMediaFrame embed={embed} imageUrl={COVER} loopUrl={LOOP} alt="Supino" />);
    expect(full.container.querySelector('iframe')).toBeTruthy();
    expect(full.container.querySelector('video')).toBeNull();
    cleanup();
    const loop = render(<ExerciseMediaFrame embed={null} imageUrl={COVER} loopUrl={LOOP} alt="Supino" />);
    expect(loop.container.querySelector('video')!.loop).toBe(true);
    cleanup();
    const none = render(<ExerciseMediaFrame embed={null} imageUrl={COVER} alt="Supino" />);
    expect(none.container.innerHTML).toBe('');
  });
});
