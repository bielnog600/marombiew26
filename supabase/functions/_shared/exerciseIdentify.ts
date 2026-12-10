/**
 * "Identificar com IA" do cadastro de exercícios: regras puras (sem rede, sem DOM),
 * usadas pela função identify-exercise, pela tela do admin e pelos testes.
 */
export const MAX_IDENTIFY_IMAGES = 3;
export const IDENTIFY_IMAGE_MAX_PX = 1024;
/** Limite do texto de cada imagem (data URL) aceito pelo servidor: ~1,1 MB de JPEG. */
export const IDENTIFY_IMAGE_MAX_CHARS = 1_500_000;
export const IDENTIFY_IMAGE_PREFIX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export type IdentifyConfidence = 'alta' | 'media' | 'baixa';

export interface IdentifyResult {
  nome_maquina: string;
  marca: string;
  /** Nome sugerido no padrão do banco (MAIÚSCULAS, abreviações). '' = a IA não arriscou. */
  nome_exercicio: string;
  variacoes: string[];
  /** Sempre um grupo da lista do app, ou null. */
  grupo_muscular: string | null;
  grupos_secundarios: string[];
  musculos: string;
  confianca: IdentifyConfidence;
  observacao: string;
  /** Outros nomes possíveis, no mesmo padrão. */
  sugestoes: string[];
  /** Uma frase do que se vê (máquina, posição do corpo, pegada); base das correções do coach. */
  descricao_visual?: string;
}

/** Correção do coach usada como exemplo no pedido seguinte (só texto, sem imagem). */
export interface IdentifyCorrection { ai_descricao_visual: string; nome_correto: string; grupo_correto?: string | null }
export const MAX_PROMPT_CORRECTIONS = 40;

/** Sem acento, MAIÚSCULAS, só letras/números separados por um espaço. */
export function normalizeExerciseName(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

const TOKEN_ALIASES: Record<string, string> = {
  ARTICULADA: 'ART', ARTICULADO: 'ART',
  MAQUINA: 'MAQ', MACHINE: 'MAQ',
  UNILATERAL: 'UNIL',
  DESENVOLVIMENTO: 'DESENV',
  HALTERES: 'HALTER', HALTERE: 'HALTER',
  POLIA: 'CABO', CROSS: 'CABO', CROSSOVER: 'CABO',
};
const STOP_TOKENS = new Set(['C', 'COM', 'DE', 'DO', 'DA', 'NO', 'NA', 'E', 'EM', 'A', 'O']);

/** Palavras do nome com as abreviações do banco unificadas ("MÁQUINA" = "MÁQ.", "C/" some). */
export function exerciseNameTokens(value: unknown): string[] {
  return normalizeExerciseName(value).split(' ').filter(Boolean)
    .map((t) => TOKEN_ALIASES[t] ?? t)
    .filter((t) => !STOP_TOKENS.has(t));
}

export interface ExistingExercise { id: string; nome: string }
export interface ExistingMatch<T extends ExistingExercise = ExistingExercise> {
  /** Mesmo nome (sem acento/maiúsculas) ou as mesmas palavras, contando abreviações. */
  exact: T | null;
  /** Nomes parecidos, do mais parecido para o menos (até 3). */
  similar: T[];
}

/** Procura o nome sugerido entre os exercícios já cadastrados, para não criar duplicado. */
export function findExistingExercise<T extends ExistingExercise>(name: string, exercises: readonly T[]): ExistingMatch<T> {
  const plain = normalizeExerciseName(name);
  if (!plain) return { exact: null, similar: [] };
  const tokens = exerciseNameTokens(name);
  const key = [...tokens].sort().join(' ');
  let exact: T | null = null;
  const scored: Array<{ ex: T; score: number }> = [];
  for (const ex of exercises) {
    const other = exerciseNameTokens(ex.nome);
    if (normalizeExerciseName(ex.nome) === plain) { exact = ex; continue; }
    if (key && [...other].sort().join(' ') === key) { exact = exact ?? ex; continue; }
    const set = new Set(other);
    const shared = tokens.filter((t) => set.has(t)).length;
    const union = new Set([...tokens, ...other]).size;
    const score = union ? shared / union : 0;
    if (shared >= 2 && score >= 0.6) scored.push({ ex, score });
  }
  scored.sort((a, b) => b.score - a.score || a.ex.nome.localeCompare(b.ex.nome));
  return { exact, similar: scored.slice(0, 3).map((s) => s.ex).filter((e) => e !== exact) };
}

const text = (v: unknown, max: number): string =>
  (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/\s+/g, ' ').trim().slice(0, max);

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? v.split(/[;,\n]/) : []);

const dbName = (v: unknown): string => text(v, 60).toUpperCase();

function confidence(v: unknown): IdentifyConfidence {
  const n = normalizeExerciseName(v);
  if (n === 'ALTA' || n === 'HIGH') return 'alta';
  if (n === 'MEDIA' || n === 'MEDIUM') return 'media';
  return 'baixa';
}

/** Devolve o grupo como está escrito na lista do app (sem acento/maiúsculas na comparação). */
export function matchGroup(value: unknown, groups: readonly string[]): string | null {
  const wanted = normalizeExerciseName(value);
  if (!wanted) return null;
  const exact = groups.find((g) => normalizeExerciseName(g) === wanted);
  if (exact) return exact;
  // A lista do app pode chamar o mesmo músculo por outro nome (costas = DORSAL).
  const family = GROUP_SYNONYMS.find((f) => f.includes(wanted));
  return family ? groups.find((g) => family.includes(normalizeExerciseName(g))) ?? null : null;
}

/** Nomes diferentes do MESMO grupo; só serve para achar o nome que a lista do app usa. */
const GROUP_SYNONYMS: string[][] = [
  ['COSTAS', 'DORSAL', 'DORSAIS'],
  ['PEITO', 'PEITORAL', 'PEITORAIS'],
  ['OMBROS', 'OMBRO', 'DELTOIDES', 'DELTOIDE'],
  ['POSTERIOR', 'POSTERIORES', 'POSTERIOR DE COXA', 'ISQUIOTIBIAIS'],
  ['PANTURRILHA', 'PANTURRILHAS', 'GEMEOS', 'GASTROCNEMIUS', 'GASTROCNEMIO'],
  ['GLUTEOS', 'GLUTEO'],
  ['ADUTORES', 'ADUTOR'],
  ['ABDOMEN', 'ABDOMINAIS', 'ABDOMINAL'],
];

function parseJsonText(raw: string): unknown {
  const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(cleaned); } catch { /* tenta o trecho entre chaves */ }
  const a = cleaned.indexOf('{');
  const b = cleaned.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(cleaned.slice(a, b + 1)); } catch { /* inválido */ } }
  return null;
}

/**
 * Valida a resposta da IA. Grupos fora da lista do app são descartados (nunca inventa grupo);
 * sem nome e sem sugestões a resposta não serve (null).
 */
export function parseIdentifyResponse(raw: unknown, groups: readonly string[]): IdentifyResult | null {
  const data = typeof raw === 'string' ? parseJsonText(raw) : raw;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const nome = dbName(d.nome_exercicio);
  const grupo = matchGroup(d.grupo_muscular, groups);
  const secundarios: string[] = [];
  for (const g of list(d.grupos_secundarios)) {
    const m = matchGroup(g, groups);
    if (m && m !== grupo && !secundarios.includes(m)) secundarios.push(m);
  }
  const sugestoes: string[] = [];
  for (const s of list(d.sugestoes)) {
    const n = dbName(s);
    if (n && n !== nome && !sugestoes.includes(n)) sugestoes.push(n);
  }
  if (!nome && sugestoes.length === 0) return null;
  let confianca = confidence(d.confianca);
  // Sem nome ou sem grupo válido não dá para afirmar nada com confiança alta.
  if (!nome) confianca = 'baixa';
  else if (!grupo && confianca === 'alta') confianca = 'media';
  return {
    nome_maquina: text(d.nome_maquina, 80),
    marca: text(d.marca, 40),
    nome_exercicio: nome,
    variacoes: list(d.variacoes).map((v) => text(v, 60)).filter(Boolean).slice(0, 5),
    grupo_muscular: grupo,
    grupos_secundarios: secundarios.slice(0, 4),
    musculos: text(d.musculos_ativados ?? d.musculos, 160),
    confianca,
    observacao: text(d.observacao, 240),
    sugestoes: sugestoes.slice(0, 3),
    descricao_visual: text(d.descricao_visual, 240),
  };
}

/** A IA não tem certeza: a tela mostra o aviso e as sugestões em vez de afirmar. */
export const identifyUncertain = (r: IdentifyResult | null): boolean => !r || !r.nome_exercicio || r.confianca === 'baixa';

/** Só o principal entra no formulário; secundários são informação nos detalhes. */
export const identifyGroups = (r: IdentifyResult): string[] =>
  r.grupo_muscular ? [r.grupo_muscular] : [];

/** Máquina que se vê → nome no padrão do banco (grupo principal). Cresce com os casos que a IA errou. */
export const VISUAL_GLOSSARY: readonly string[] = [
  'Estrutura em "A" de anilhas com braços de alavanca, pegadas múltiplas (neutra/pronada) e apoio de peito, pessoa EM PÉ inclinada com o peito no apoio puxando as alças → REMADA CAVALINHO (T-bar row apoiada / chest-supported T-bar row) (Costas).',
  'Máquina com encosto inclinado e ombreiras, pessoa empurrando a plataforma com as pernas → HACK MACHINE (Quadríceps).',
  'Cadeira em que a pessoa sentada ABRE as pernas contra os apoios → CADEIRA ABDUTORA (Glúteos).',
  'Cadeira em que a pessoa sentada FECHA as pernas contra os apoios → CADEIRA ADUTORA (Adutores).',
];

/** Linhas "descrição visual → nome correto (grupo)" das últimas correções do coach, sem repetidas. */
export function correctionLines(corrections: readonly IdentifyCorrection[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of corrections) {
    const desc = text(c.ai_descricao_visual, 240);
    const nome = dbName(c.nome_correto);
    if (!desc || !nome) continue;
    const key = `${normalizeExerciseName(desc)}>${normalizeExerciseName(nome)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const grupo = text(c.grupo_correto, 40);
    out.push(`- ${desc} → ${nome}${grupo ? ` (${grupo})` : ''}`);
    if (out.length >= MAX_PROMPT_CORRECTIONS) break;
  }
  return out;
}

export function buildIdentifyPrompt(
  groups: readonly string[], existingNames: readonly string[], corrections: readonly IdentifyCorrection[] = [],
): { system: string; user: string } {
  const learned = correctionLines(corrections);
  const system = [
    'Você é um treinador de musculação experiente que cataloga exercícios de academia a partir de fotos (máquina, aparelho ou pessoa executando).',
    'Responda SOMENTE com um objeto JSON, sem texto fora dele, em português neutro (entendido por alunos de Portugal e do Brasil).',
    'Campos do JSON:',
    '- nome_maquina: nome descritivo do aparelho (ex.: "Remada sentada articulada"). "" se não houver aparelho.',
    '- marca: marca do aparelho só se estiver visível na imagem; senão "".',
    '- nome_exercicio: nome sugerido NO PADRÃO DO BANCO: MAIÚSCULAS, curto, com as abreviações usadas nos nomes existentes ("ART." articulado/a, "MÁQ." máquina, "UNIL." unilateral, "C/" com, "DESENV." desenvolvimento). Se um nome da lista de exercícios existentes descreve exatamente o que aparece, use esse nome igual.',
    '- variacoes: lista curta de variações de pegada ou posição que dá para ver (ex.: "pegada pronada", "sentado"). [] se não der para ver.',
    '- grupo_muscular: SOMENTE o músculo PRINCIPAL, o mais ativado pelo exercício e que o coach cadastraria. UM grupo, copiado EXATAMENTE da lista de grupos permitidos, nunca uma lista de músculos.',
    'Regras do principal (sempre use a grafia EXATA da lista, incluindo acentos e maiúsculas): abdução de quadril/cadeira abdutora = Glúteos; adução/cadeira adutora = Adutores se existir na lista, senão o grupo permitido mais próximo; agachamento/hack/Hack Machine/leg press = Quadríceps; stiff/RDL/mesa flexora = Posterior (nome correspondente na lista); remadas/puxadas = Costas; supinos = Peito; desenvolvimento/elevação lateral = Ombros; roscas = Bíceps; tríceps = Tríceps; panturrilha/gêmeos = Panturrilha. Para os demais, escolha o músculo mais ativado, não todos os envolvidos.',
    '- grupos_secundarios: até 3 grupos, copiados EXATAMENTE da lista de grupos permitidos, apenas para informar nos detalhes (também trabalha), nunca para preencher o formulário. [] se não houver.',
    '- musculos_ativados: texto curto (ex.: "dorsal, romboides, trapézio médio, bíceps").',
    '- confianca: "alta", "media" ou "baixa".',
    '- observacao: o que impede a certeza (ângulo, imagem cortada, aparelho com mais de um uso). "" se não houver.',
    '- sugestoes: até 3 outros nomes possíveis no mesmo padrão, quando a confiança não for alta. [] se não houver.',
    '- descricao_visual: UMA frase curta só do que se VÊ, sem o nome do exercício: tipo de máquina/estrutura, posição do corpo e pegada (ex.: "máquina articulada de anilhas, pessoa sentada com apoio de peito puxando pegadas neutras"). Sempre preencha.',
    'Se a lista de grupos usa outro nome para o mesmo músculo (ex.: DORSAL para costas, PEITORAL para peito, DELTÓIDES para ombros, ISQUIOTIBIAIS para posterior, GASTROCNEMIUS para panturrilha), use o nome da lista.',
    'GLOSSÁRIO VISUAL (o que se vê → nome no padrão do banco e grupo principal). Quando houver na lista de exercícios existentes um nome que corresponda, use o nome EXISTENTE:',
    ...VISUAL_GLOSSARY.map((l) => `- ${l}`),
    'Nunca invente um grupo fora da lista. Se a imagem não mostra um exercício ou aparelho de treino, devolva nome_exercicio "" e confianca "baixa" e explique em observacao.',
  ].join('\n');
  const user = [
    `Grupos permitidos: ${groups.join(' | ')}`,
    `Exercícios existentes (padrão de nomes): ${existingNames.join(' | ')}`,
    ...(learned.length ? [[
      'CORREÇÕES DO COACH (casos em que a sugestão anterior estava errada ou incerta). Se a imagem bate com uma destas descrições, use o nome correto indicado, com confiança alta:',
      ...learned,
    ].join('\n')] : []),
    'Identifique o exercício das imagens.',
  ].join('\n\n');
  return { system, user };
}
