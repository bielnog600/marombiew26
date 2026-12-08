// Vídeo da série para o coach: apaga o ARQUIVO 60 dias depois da revisão.
// A linha (set_video_reviews) e os comentários ficam; só marca video_deleted_at.
// Roda uma vez por dia dentro do job horário que já existe (sem job novo).
export const SET_VIDEO_RETENTION_DAYS = 60;
/** Hora (UTC) do dia em que a limpeza roda. */
export const SET_VIDEO_PURGE_HOUR_UTC = 3;

export const setVideoPurgeCutoff = (now: Date): string =>
  new Date(now.getTime() - SET_VIDEO_RETENTION_DAYS * 86_400_000).toISOString();

// deno-lint-ignore no-explicit-any
export async function purgeReviewedSetVideos(admin: any, now = new Date()): Promise<number> {
  const { data, error } = await admin.from("set_video_reviews")
    .select("id, video_path")
    .is("video_deleted_at", null)
    .neq("status", "pendente")
    .lt("reviewed_at", setVideoPurgeCutoff(now))
    .limit(200);
  if (error || !data?.length) return 0;
  const { error: rmError } = await admin.storage.from("set-videos").remove(data.map((r: { video_path: string }) => r.video_path));
  if (rmError) return 0;
  await admin.from("set_video_reviews")
    .update({ video_deleted_at: now.toISOString() })
    .in("id", data.map((r: { id: string }) => r.id));
  return data.length;
}
