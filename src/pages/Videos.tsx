import React from 'react';
import AppLayout from '@/components/AppLayout';
import SetVideoList from '@/components/setVideo/admin/SetVideoList';

/** Admin: vídeos das séries enviados pelos alunos, para revisar e responder. */
const Videos: React.FC = () => (
  <AppLayout title="Vídeos">
    <div className="animate-fade-in space-y-4 pb-6">
      <p className="text-sm text-muted-foreground">Séries gravadas pelos alunos no treino. Abra um vídeo para ver as reps contadas, comentar no ponto exato e responder.</p>
      <SetVideoList />
    </div>
  </AppLayout>
);

export default Videos;
