import AdminRecapButton from '@/components/recap/AdminRecapButton';
import AdminStudentXpCard from '@/components/xp/AdminStudentXpCard';
import StudentFoodScans from '@/components/admin/StudentFoodScans';
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import AppLayout from '@/components/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import AiPlansList from '@/components/AiPlansList';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { ArrowLeft, Plus, ClipboardList, User, Target, FileText, ScanLine, Pencil, Trash2, Heart, Bot, Download, Loader2, BarChart3, UtensilsCrossed, FileQuestion, Dumbbell, Flame, HeartPulse } from 'lucide-react';
import { Activity, Bike } from 'lucide-react';
import StudentBehavior360 from '@/components/consultoria/StudentBehavior360';
import StudentTrainingTab from '@/components/student/StudentTrainingTab';
import StudentDietTab from '@/components/student/StudentDietTab';
import StudentCardioTab from '@/components/student/StudentCardioTab';
import StudentTabataTab from '@/components/student/StudentTabataTab';
import AssessmentComparison from '@/components/AssessmentComparison';
import DietQuestionnairesList from '@/components/DietQuestionnairesList';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Sparkles } from 'lucide-react';
import KarvonenZones from '@/components/KarvonenZones';
import StudentFinancialTab from '@/components/financial/StudentFinancialTab';
import StudentExerciseVideos from '@/components/admin/StudentExerciseVideos';
import SetVideoList from '@/components/setVideo/admin/SetVideoList';
import { VideoRequestProvider } from '@/components/setVideo/admin/VideoRequestControl';
import { Wallet, Bug } from 'lucide-react';
import ClientErrorsTab from '@/components/admin/ClientErrorsTab';
import PainAndMissedTab from '@/components/admin/PainAndMissedTab';
import AdminWeightTrackingDialog from '@/components/admin/AdminWeightTrackingDialog';
import AiBodyCompositionDialog from '@/components/admin/AiBodyCompositionDialog';
import { Scale } from 'lucide-react';
import SyncFailuresCard from '@/components/admin/SyncFailuresCard';
import LiveCorrectionPremiumCard from '@/components/admin/LiveCorrectionPremiumCard';
import MealWeighPremiumCard from '@/components/admin/MealWeighPremiumCard';
import StudentMealWeighLogs from '@/components/admin/StudentMealWeighLogs';
import EstimateCalibrationPanel from '@/components/admin/EstimateCalibrationPanel';
import StudentAiCostCard from '@/components/admin/StudentAiCostCard';
import { ScanEye } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { RACA_OPTIONS, fichaUpdatedFields, type DadosPerfil } from '../../supabase/functions/_shared/questionnaireProfile';

const FichaBadge = ({ show, date }: { show: boolean; date: string | null }) =>
  show && date ? (
    <Badge variant="outline" className="ml-2 h-5 px-1.5 text-[10px] font-normal text-primary border-primary/40 align-middle">
      Atualizado pela ficha em {new Date(date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
    </Badge>
  ) : null;

const AlunoDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'avaliacoes';
  const [profile, setProfile] = useState<any>(null);
  const [studentProfile, setStudentProfile] = useState<any>(null);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [lowCostNextReview, setLowCostNextReview] = useState<string | null>(null);
  const [goals, setGoals] = useState<any[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [postureScans, setPostureScans] = useState<any[]>([]);
  const [latestFcRepouso, setLatestFcRepouso] = useState<number | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [weightDialogOpen, setWeightDialogOpen] = useState(false);
  const [aiAssessmentOpen, setAiAssessmentOpen] = useState(false);
  const [lastFicha, setLastFicha] = useState<{ responded_at: string | null; dados_perfil: DadosPerfil | null } | null>(null);

  useEffect(() => {
    if (id) loadData();
  }, [id]);

  const loadData = async () => {
    const { data: prof } = await supabase.from('profiles').select('*').eq('user_id', id).maybeSingle();
    setProfile(prof);

    const { data: sp } = await supabase.from('students_profile').select('*').eq('user_id', id).maybeSingle();
    setStudentProfile(sp);

    const { data: ficha } = await supabase
      .from('diet_questionnaires')
      .select('responded_at, dados_perfil')
      .eq('student_id', id)
      .eq('status', 'completed')
      .not('dados_perfil', 'is', null)
      .order('responded_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    setLastFicha((ficha as any) ?? null);

    const { data: avals } = await supabase.from('assessments').select('*').eq('student_id', id).order('created_at', { ascending: false });
    setAssessments(avals ?? []);

    const { data: g } = await supabase.from('goals').select('*').eq('student_id', id).order('created_at', { ascending: false });
    setGoals(g ?? []);

    const { data: n } = await supabase.from('progress_notes').select('*').eq('student_id', id).order('created_at', { ascending: false });
    setNotes(n ?? []);

    const { data: ps } = await supabase.from('posture_scans').select('*').eq('student_id', id).order('created_at', { ascending: false });
    setPostureScans(ps ?? []);

    // Find next Low Cost review across non-draft active plans (treino + dieta)
    if (sp?.low_cost) {
      const { data: plansWithReview } = await supabase
        .from('ai_plans')
        .select('low_cost_next_review_at')
        .eq('student_id', id)
        .eq('is_draft', false)
        .in('tipo', ['treino', 'dieta'])
        .not('low_cost_next_review_at', 'is', null)
        .order('low_cost_next_review_at', { ascending: true })
        .limit(1);
      setLowCostNextReview(plansWithReview?.[0]?.low_cost_next_review_at ?? null);
    } else {
      setLowCostNextReview(null);
    }

    // Load latest FC repouso from vitals
    if (avals && avals.length > 0) {
      const { data: v } = await supabase.from('vitals').select('fc_repouso').eq('assessment_id', avals[0].id).maybeSingle();
      setLatestFcRepouso(v?.fc_repouso ?? null);
    }
  };

  const handleDeleteAssessment = async (assessmentId: string) => {
    // Delete related data first
    await Promise.all([
      supabase.from('anthropometrics').delete().eq('assessment_id', assessmentId),
      supabase.from('skinfolds').delete().eq('assessment_id', assessmentId),
      supabase.from('composition').delete().eq('assessment_id', assessmentId),
      supabase.from('vitals').delete().eq('assessment_id', assessmentId),
      supabase.from('performance_tests').delete().eq('assessment_id', assessmentId),
      supabase.from('anamnese').delete().eq('assessment_id', assessmentId),
      supabase.from('posture').delete().eq('assessment_id', assessmentId),
      supabase.from('assessment_photos').delete().eq('assessment_id', assessmentId),
    ]);
    const { error } = await supabase.from('assessments').delete().eq('id', assessmentId);
    if (error) { toast.error('Erro ao deletar: ' + error.message); return; }
    toast.success('Avaliação deletada.');
    setAssessments(prev => prev.filter(a => a.id !== assessmentId));
  };

  const handleImportFox = async () => {
    if (!importUrl.trim()) {
      toast.error('Cole a URL do relatório Fox');
      return;
    }
    setImportLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('import-fox-assessment', {
        body: { url: importUrl.trim(), studentId: id },
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || 'Erro ao importar');
      } else {
        toast.success('Avaliação importada com sucesso!');
        setImportDialogOpen(false);
        setImportUrl('');
        loadData();
      }
    } catch (err: any) {
      toast.error('Erro ao importar: ' + (err.message || 'erro desconhecido'));
    }
    setImportLoading(false);
  };

  const fichaFields = fichaUpdatedFields(lastFicha?.dados_perfil, { ...(studentProfile ?? {}), telefone: profile?.telefone });
  const fichaDate = lastFicha?.responded_at ?? null;
  const fichaPeso = lastFicha?.dados_perfil?.aplicados?.peso;

  if (!profile) {
    return (
      <AppLayout title="Carregando...">
        <div className="flex items-center justify-center h-64 text-muted-foreground">Carregando...</div>
      </AppLayout>
    );
  }

  return (
    <AppLayout title={profile.nome || 'Aluno'}>
      <div className="space-y-6 animate-fade-in">
        <Button variant="ghost" onClick={() => navigate(-1)} className="mb-2">
          <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
        </Button>

        <Card className="glass-card">
          <CardContent className="p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/20 text-primary text-2xl font-bold">
                {(profile.nome || '?')[0].toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-bold truncate">{profile.nome}</h2>
                  {studentProfile?.low_cost && (
                    <Badge variant="secondary" className="gap-1">
                      <Sparkles className="h-3 w-3" /> Low Cost
                    </Badge>
                  )}
                  {studentProfile?.premium_camera && (
                    <Badge className="gap-1">
                      <ScanEye className="h-3 w-3" /> Correção ao vivo
                    </Badge>
                  )}
                  {studentProfile?.premium_scale && (
                    <Badge className="gap-1">
                      <Scale className="h-3 w-3" /> Pesar refeição
                    </Badge>
                  )}
                </div>
                <p className="text-muted-foreground">{profile.email}</p>
                {profile.telefone && <p className="text-sm text-muted-foreground">{profile.telefone}<FichaBadge show={fichaFields.has('telefone')} date={fichaDate} /></p>}
                {studentProfile?.low_cost && lowCostNextReview && (
                  <p className="text-xs text-primary mt-1">
                    Próxima revisão automática:{' '}
                    {new Date(lowCostNextReview).toLocaleDateString('pt-BR', {
                      day: '2-digit', month: '2-digit', year: 'numeric'
                    })}
                  </p>
                )}
                {studentProfile?.low_cost && !lowCostNextReview && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Revisão automática será agendada após o primeiro treino/dieta gerado.
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue={initialTab} data-no-swipe>
          <div className="overflow-x-auto -mx-4 px-4 pb-2">
            <TabsList className="bg-secondary w-max min-w-full">
              <TabsTrigger value="perfil" className="text-xs sm:text-sm"><User className="mr-1 h-4 w-4 shrink-0" /> Perfil</TabsTrigger>
              <TabsTrigger value="comportamento" className="text-xs sm:text-sm"><Activity className="mr-1 h-4 w-4 shrink-0" /> 360°</TabsTrigger>
              <TabsTrigger value="avaliacoes" className="text-xs sm:text-sm"><ClipboardList className="mr-1 h-4 w-4 shrink-0" /> Avaliações</TabsTrigger>
              <TabsTrigger value="comparar" className="text-xs sm:text-sm"><BarChart3 className="mr-1 h-4 w-4 shrink-0" /> Comparar</TabsTrigger>
              <TabsTrigger value="treinos" className="text-xs sm:text-sm"><Dumbbell className="mr-1 h-4 w-4 shrink-0" /> Treinos</TabsTrigger>
              <TabsTrigger value="cardio" className="text-xs sm:text-sm"><HeartPulse className="mr-1 h-4 w-4 shrink-0" /> Cardio</TabsTrigger>
              <TabsTrigger value="dietas" className="text-xs sm:text-sm"><UtensilsCrossed className="mr-1 h-4 w-4 shrink-0" /> Dietas</TabsTrigger>
              <TabsTrigger value="fichas" className="text-xs sm:text-sm"><FileQuestion className="mr-1 h-4 w-4 shrink-0" /> Fichas</TabsTrigger>
              <TabsTrigger value="financeiro" className="text-xs sm:text-sm"><Wallet className="mr-1 h-4 w-4 shrink-0" /> Financeiro</TabsTrigger>
              <TabsTrigger value="dor" className="text-xs sm:text-sm"><span className="mr-1 text-[#ff4d4d]">⚠</span> Dor e faltas</TabsTrigger>
              <TabsTrigger value="erros" className="text-xs sm:text-sm"><Bug className="mr-1 h-4 w-4 shrink-0" /> Erros do app</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="perfil" className="space-y-4">
            <AdminStudentXpCard studentId={id!} />
            <AdminRecapButton studentId={id!} />
            <Card className="glass-card">
              <CardContent className="p-6">
                {studentProfile ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div><span className="text-muted-foreground">Sexo:</span> <span className="ml-2 capitalize">{studentProfile.sexo || '-'}</span></div>
                    <div><span className="text-muted-foreground">Nascimento:</span> <span className="ml-2">{studentProfile.data_nascimento || '-'}</span><FichaBadge show={fichaFields.has('data_nascimento')} date={fichaDate} /></div>
                    <div><span className="text-muted-foreground">Altura:</span> <span className="ml-2">{studentProfile.altura ? `${studentProfile.altura} cm` : '-'}</span><FichaBadge show={fichaFields.has('altura')} date={fichaDate} /></div>
                    <div><span className="text-muted-foreground">Raça:</span> <span className="ml-2">{RACA_OPTIONS.find(o => o.value === studentProfile.raca)?.label || studentProfile.raca || '-'}</span><FichaBadge show={fichaFields.has('raca')} date={fichaDate} /></div>
                    <div><span className="text-muted-foreground">Objetivo:</span> <span className="ml-2">{studentProfile.objetivo || '-'}</span><FichaBadge show={fichaFields.has('objetivo')} date={fichaDate} /></div>
                    {fichaPeso != null && (
                      <div><span className="text-muted-foreground">Peso pela ficha:</span> <span className="ml-2">{fichaPeso} kg</span><FichaBadge show date={fichaDate} /></div>
                    )}
                    <div className="col-span-full"><span className="text-muted-foreground">Restrições:</span> <span className="ml-2">{studentProfile.restricoes || '-'}</span><FichaBadge show={fichaFields.has('restricoes')} date={fichaDate} /></div>
                    <div className="col-span-full"><span className="text-muted-foreground">Lesões:</span> <span className="ml-2">{studentProfile.lesoes || '-'}</span><FichaBadge show={fichaFields.has('lesoes')} date={fichaDate} /></div>
                    <div className="col-span-full"><span className="text-muted-foreground">Observações:</span> <span className="ml-2 whitespace-pre-line">{studentProfile.observacoes || '-'}</span><FichaBadge show={fichaFields.has('observacoes')} date={fichaDate} /></div>
                  </div>
                ) : (
                  <p className="text-muted-foreground">Perfil detalhado não cadastrado.</p>
                )}
              </CardContent>
            </Card>
            <LiveCorrectionPremiumCard
              studentId={id!}
              studentProfile={studentProfile}
              onChanged={(v) => setStudentProfile((prev: any) => (prev ? { ...prev, premium_camera: v } : prev))}
              onDepthLevelChanged={(v) => setStudentProfile((prev: any) => (prev ? { ...prev, camera_depth_level: v } : prev))}
              studentName={profile.nome}
              onVoiceChanged={(patch) => setStudentProfile((prev: any) => (prev ? { ...prev, ...patch } : prev))}
            />
            <MealWeighPremiumCard
              studentId={id!}
              studentProfile={studentProfile}
              onChanged={(v) => setStudentProfile((prev: any) => (prev ? { ...prev, premium_scale: v } : prev))}
            />
            <StudentAiCostCard studentId={id!} />
          </TabsContent>

          <TabsContent value="comportamento">
            <SyncFailuresCard studentId={id!} />
            <StudentBehavior360 studentId={id!} studentName={profile?.nome} />
          </TabsContent>

          <TabsContent value="avaliacoes">
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => navigate(`/nova-avaliacao/${id}`)} className="font-semibold">
                  <Plus className="mr-2 h-4 w-4" /> Nova Avaliação
                </Button>
                <Button variant="outline" className="font-semibold" onClick={() => setAiAssessmentOpen(true)}>
                  <Bot className="mr-2 h-4 w-4 text-primary" /> Avaliação IA
                </Button>
                <Button variant="outline" className="font-semibold" onClick={() => setWeightDialogOpen(true)}>
                  <Scale className="mr-2 h-4 w-4" /> Registrar peso
                </Button>
                <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="font-semibold">
                      <Download className="mr-2 h-4 w-4" /> Importar Fox
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="glass-card">
                    <DialogHeader>
                      <DialogTitle>Importar Avaliação do Fox</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label>URL do Relatório Fox</Label>
                        <Input
                          placeholder="https://app.foxavaliacaofisica.com.br/relatorio/full/..."
                          value={importUrl}
                          onChange={(e) => setImportUrl(e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">
                          Cole a URL completa do relatório do Fox Avaliação Física (incluindo o token).
                        </p>
                      </div>
                      <Button
                        onClick={handleImportFox}
                        disabled={importLoading}
                        className="w-full font-semibold"
                      >
                        {importLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Importando...</> : 'Importar Avaliação'}
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
              {assessments.length === 0 ? (
                <Card className="glass-card">
                  <CardContent className="p-6 text-center text-muted-foreground">Nenhuma avaliação registrada.</CardContent>
                </Card>
              ) : (
                assessments.map((a) => (
                  <Card key={a.id} className="glass-card hover:border-primary/30 transition-colors">
                    <CardContent className="p-4 flex items-center justify-between">
                      <div className="cursor-pointer flex-1" onClick={() => navigate(`/relatorio/${a.id}`)}>
                        <p className="font-medium">Avaliação</p>
                        <p className="text-sm text-muted-foreground">
                          {new Date(a.created_at).toLocaleDateString('pt-BR')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary" onClick={() => navigate(`/nova-avaliacao/${id}?edit=${a.id}`)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive">
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Deletar avaliação?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Esta ação não pode ser desfeita. Todos os dados desta avaliação serão removidos permanentemente.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeleteAssessment(a.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                Deletar
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}

              {/* Posture scans section inside avaliacoes */}
              <div className="mt-6 pt-4 border-t border-border">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <ScanLine className="h-4 w-4 text-primary" /> Análise Postural
                  </h3>
                  <Button size="sm" onClick={() => navigate(`/postura/${id}`)} className="font-semibold">
                    <Plus className="mr-1 h-3 w-3" /> Nova Análise
                  </Button>
                </div>
                {postureScans.length === 0 ? (
                  <Card className="glass-card">
                    <CardContent className="p-4 text-center text-muted-foreground text-sm">Nenhuma análise postural registrada.</CardContent>
                  </Card>
                ) : (
                  postureScans.map((s) => (
                    <Card key={s.id} className="glass-card hover:border-primary/30 transition-colors mb-2">
                      <CardContent className="p-4 flex items-center justify-between">
                        <div className="cursor-pointer flex-1" onClick={() => navigate(`/postura/${id}`)}>
                          <p className="font-medium">Análise Postural</p>
                          <p className="text-sm text-muted-foreground">
                            {new Date(s.created_at).toLocaleDateString('pt-BR')}
                          </p>
                          {s.notes && <p className="text-xs text-muted-foreground mt-1">{s.notes}</p>}
                        </div>
                        <div className="flex items-center gap-1">
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive">
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Deletar análise postural?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Esta ação não pode ser desfeita. Todos os dados desta análise serão removidos permanentemente.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={async () => {
                                  const { error } = await supabase.from('posture_scans').delete().eq('id', s.id);
                                  if (error) { toast.error('Erro ao deletar: ' + error.message); return; }
                                  toast.success('Análise deletada.');
                                  setPostureScans(prev => prev.filter(p => p.id !== s.id));
                                }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                  Deletar
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            </div>
          </TabsContent>


          <TabsContent value="comparar">
            <AssessmentComparison studentId={id!} studentName={profile?.nome} assessments={assessments} />
          </TabsContent>

          <TabsContent value="treinos">
            <div className="space-y-4">
              <Card className="glass-card border-primary/30">
                <CardContent className="p-6 text-center space-y-3">
                  <Bot className="h-10 w-10 mx-auto text-primary" />
                  <h3 className="text-lg font-bold">Agente de Treino</h3>
                  <p className="text-muted-foreground text-sm">Gere treinos personalizados com IA baseados nos dados do aluno.</p>
                  <Button onClick={() => navigate(`/treino-ia/${id}`)} className="font-semibold">
                    <Bot className="mr-2 h-4 w-4" /> Gerar Treino
                  </Button>
                </CardContent>
              </Card>
              <VideoRequestProvider studentId={id!}><StudentTrainingTab studentId={id!} /></VideoRequestProvider>
              <SetVideoList studentId={id!} title="Vídeos" />
              <StudentExerciseVideos
                studentId={id!}
                studentPhone={profile?.telefone ?? studentProfile?.telefone ?? null}
                studentName={profile?.nome ?? null}
              />
            </div>
          </TabsContent>

          <TabsContent value="cardio">
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Card className="glass-card border-primary/30">
                  <CardContent className="p-6 text-center space-y-3">
                    <Flame className="h-10 w-10 mx-auto text-primary" />
                    <h3 className="text-lg font-bold">TABATA IA</h3>
                    <p className="text-muted-foreground text-sm">Gere treinos HIIT/TABATA seguros e personalizados ao perfil do aluno.</p>
                    <Button onClick={() => navigate(`/tabata-ia/${id}`)} className="font-semibold w-full">
                      <Flame className="mr-2 h-4 w-4" /> Gerar TABATA
                    </Button>
                  </CardContent>
                </Card>
                <Card className="glass-card border-primary/30">
                  <CardContent className="p-6 text-center space-y-3">
                    <HeartPulse className="h-10 w-10 mx-auto text-primary" />
                    <h3 className="text-lg font-bold">Cardio IA</h3>
                    <p className="text-muted-foreground text-sm">Gere protocolos de cardio personalizados (passadeira, bike, elíptica, escada) com zona Karvonen alvo.</p>
                    <Button onClick={() => navigate(`/cardio-ia/${id}`)} className="font-semibold w-full">
                      <HeartPulse className="mr-2 h-4 w-4" /> Gerar Cardio com IA
                    </Button>
                  </CardContent>
                </Card>
                <Card className="glass-card border-primary/30 sm:col-span-2">
                  <CardContent className="p-6 text-center space-y-3">
                    <Bike className="h-10 w-10 mx-auto text-primary" />
                    <h3 className="text-lg font-bold">Ciclismo</h3>
                    <p className="text-muted-foreground text-sm">Periodização para ciclistas: fases até a prova, zonas de potência/FC, teste de FTP e treinos em blocos no player.</p>
                    <Button onClick={() => navigate(`/ciclismo-ia/${id}`)} className="font-semibold w-full">
                      <Bike className="mr-2 h-4 w-4" /> Gerar periodização de ciclismo
                    </Button>
                  </CardContent>
                </Card>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-red-500" />
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Planos TABATA</h3>
                </div>
                <StudentTabataTab studentId={id!} />
              </div>

              <div className="space-y-4 pt-4 border-t border-border/50">
                <div className="flex items-center gap-2">
                  <HeartPulse className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Protocolos de Cardio</h3>
                </div>
                <StudentCardioTab studentId={id!} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="dietas">
            <div className="space-y-4">
              <Card className="glass-card border-primary/30">
                <CardContent className="p-6 text-center space-y-3">
                  <UtensilsCrossed className="h-10 w-10 mx-auto text-primary" />
                  <h3 className="text-lg font-bold">Agente de Dieta</h3>
                  <p className="text-muted-foreground text-sm">Calcule TMB, GET e gere dietas personalizadas com múltiplas estratégias.</p>
                  <Button onClick={() => navigate(`/dieta-ia/${id}`)} className="font-semibold">
                    <UtensilsCrossed className="mr-2 h-4 w-4" /> Gerar Dieta
                  </Button>
                </CardContent>
              </Card>
              <StudentDietTab studentId={id!} />
              <StudentMealWeighLogs studentId={id!} />
              <EstimateCalibrationPanel studentId={id!} />
              <StudentFoodScans studentId={id!} />
            </div>
          </TabsContent>

          <TabsContent value="fichas">
            <DietQuestionnairesList studentId={id!} studentPhone={profile?.telefone} studentName={profile?.nome} />
          </TabsContent>

          <TabsContent value="financeiro">
            <div className="mb-4"><AdminStudentXpCard studentId={id!} compact /></div>
            <StudentFinancialTab studentId={id!} studentName={profile?.nome || 'Aluno'} />
          </TabsContent>
          <TabsContent value="dor">
            <PainAndMissedTab studentId={id!} />
          </TabsContent>
          <TabsContent value="erros">
            <ClientErrorsTab studentId={id!} />
          </TabsContent>
        </Tabs>
      </div>
      <AdminWeightTrackingDialog
        open={weightDialogOpen}
        onOpenChange={setWeightDialogOpen}
        studentId={id!}
        studentName={profile?.nome}
      />
      <AiBodyCompositionDialog
        open={aiAssessmentOpen}
        onOpenChange={setAiAssessmentOpen}
        studentId={id!}
        studentName={profile?.nome}
        postureScans={postureScans}
        onSaved={loadData}
      />
    </AppLayout>
  );
};

export default AlunoDetail;
