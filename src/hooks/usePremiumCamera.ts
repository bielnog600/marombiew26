import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface PremiumCameraProfile {
  /** students_profile.premium_camera: correções da câmera liberadas pelo personal. */
  enabled: boolean;
  /** Nível de profundidade definido pelo personal (null = padrão). */
  depthLevel: string | null;
}

const OFF: PremiumCameraProfile = { enabled: false, depthLevel: null };

/** Lê premium_camera e o nível de profundidade do aluno logado; qualquer falha = sem acesso. */
export function usePremiumCameraProfile(userId: string | null | undefined): PremiumCameraProfile {
  const [profile, setProfile] = useState<PremiumCameraProfile>(OFF);
  useEffect(() => {
    if (!userId) { setProfile(OFF); return; }
    let cancelled = false;
    supabase
      .from('students_profile')
      .select('premium_camera, camera_depth_level')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        setProfile(!error && data?.premium_camera === true ? { enabled: true, depthLevel: data.camera_depth_level ?? null } : OFF);
      }, () => { if (!cancelled) setProfile(OFF); });
    return () => { cancelled = true; };
  }, [userId]);
  return profile;
}

/** Lê students_profile.premium_camera do aluno logado; qualquer falha = sem acesso. */
export function usePremiumCamera(userId: string | null | undefined): boolean {
  return usePremiumCameraProfile(userId).enabled;
}
