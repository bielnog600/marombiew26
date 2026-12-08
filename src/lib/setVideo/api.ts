/** Leituras e gravações do vídeo da série (aluno e admin). */
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { SET_VIDEO_BUCKET, exerciseKey, feedbackPatch, newVideoPatch, type ReviewDraft } from './core';

export type SetVideoReview = Tables<'set_video_reviews'>;
export type VideoRequest = Tables<'video_requests'>;
export type SetVideoListItem = SetVideoReview & { student_name: string };

/** Link temporário para tocar o vídeo (pasta privada). */
export async function signedSetVideoUrl(path: string, seconds = 3600): Promise<string | null> {
  const { data, error } = await supabase.storage.from(SET_VIDEO_BUCKET).createSignedUrl(path, seconds);
  return error ? null : data?.signedUrl ?? null;
}

/* ───────────── Aluno ───────────── */

export async function fetchOpenVideoRequests(studentId: string): Promise<VideoRequest[]> {
  const { data, error } = await supabase.from('video_requests').select('*').eq('student_id', studentId).is('fulfilled_at', null);
  if (error) throw error;
  return data ?? [];
}

export async function fetchStudentFeedback(studentId: string): Promise<SetVideoReview[]> {
  const { data, error } = await supabase.from('set_video_reviews').select('*').eq('student_id', studentId)
    .neq('status', 'pendente').order('reviewed_at', { ascending: false }).limit(40);
  if (error) throw error;
  return data ?? [];
}

/* ───────────── Admin ───────────── */

export async function listSetVideos(opts: { filter: 'pendentes' | 'revisados'; studentId?: string | null }): Promise<SetVideoListItem[]> {
  let q = supabase.from('set_video_reviews').select('*').order('created_at', { ascending: false }).limit(200);
  q = opts.filter === 'pendentes' ? q.eq('status', 'pendente') : q.neq('status', 'pendente');
  if (opts.studentId) q = q.eq('student_id', opts.studentId);
  const { data, error } = await q;
  if (error) throw error;
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.student_id))];
  const { data: profs } = ids.length ? await supabase.from('profiles').select('user_id, nome').in('user_id', ids) : { data: [] as { user_id: string; nome: string | null }[] };
  const names = new Map((profs ?? []).map((p) => [p.user_id, p.nome?.trim() || 'Aluno']));
  return rows.map((r) => ({ ...r, student_name: names.get(r.student_id) ?? 'Aluno' }));
}

export async function pendingSetVideoCount(): Promise<number> {
  const { count, error } = await supabase.from('set_video_reviews').select('id', { count: 'exact', head: true }).eq('status', 'pendente');
  return error ? 0 : count ?? 0;
}

/** Aviso ao aluno pelo mecanismo que já existe: aviso dentro do app + push. */
async function notifyStudent(studentId: string, senderId: string, title: string, message: string) {
  await supabase.from('admin_notifications').insert({ student_id: studentId, sender_id: senderId, title, message, priority: 'normal' });
  try {
    await supabase.functions.invoke('send-push-notification', { body: { user_ids: [studentId], title, message, data: { type: 'set_video_feedback' } } });
  } catch { /* push é opcional */ }
}

/** "Enviar feedback": revisado + aviso ao aluno. */
export async function sendSetVideoFeedback(review: Pick<SetVideoReview, 'id' | 'student_id' | 'exercise_name'>, draft: ReviewDraft & { reviewerId: string }) {
  const { error } = await supabase.from('set_video_reviews').update(feedbackPatch(draft) as any).eq('id', review.id);
  if (error) throw error;
  await notifyStudent(review.student_id, draft.reviewerId, 'Feedback do coach',
    `O coach respondeu ao vídeo de ${review.exercise_name}. Abra o exercício no treino para ver.`);
}

/** Pedido de vídeo do coach para um exercício (um pedido aberto por exercício). */
export async function requestVideo(studentId: string, exerciseName: string, note: string | null, requestedBy: string | null): Promise<void> {
  const { error } = await supabase.from('video_requests').insert({
    student_id: studentId, exercise_name: exerciseName, exercise_key: exerciseKey(exerciseName), note: note?.trim() || null, requested_by: requestedBy,
  });
  if (error && (error as any).code !== '23505') throw error;
}

/** "Pedir novo vídeo": guarda o que o coach escreveu, cria o pedido e avisa o aluno. */
export async function requestNewSetVideo(review: Pick<SetVideoReview, 'id' | 'student_id' | 'exercise_name'>, draft: ReviewDraft & { reviewerId: string }) {
  const { error } = await supabase.from('set_video_reviews').update(newVideoPatch(draft) as any).eq('id', review.id);
  if (error) throw error;
  await requestVideo(review.student_id, review.exercise_name, draft.comment, draft.reviewerId);
  await notifyStudent(review.student_id, draft.reviewerId, 'Coach pediu novo vídeo',
    `O coach pediu um novo vídeo de ${review.exercise_name}. Grave a série no próximo treino.`);
}

export async function listOpenVideoRequests(studentId: string): Promise<VideoRequest[]> {
  return fetchOpenVideoRequests(studentId);
}
export async function cancelVideoRequest(id: string): Promise<void> {
  const { error } = await supabase.from('video_requests').delete().eq('id', id);
  if (error) throw error;
}
