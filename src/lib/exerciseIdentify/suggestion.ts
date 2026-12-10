/**
 * Sugestão da IA depois do "FINALIZAR": o que entra sozinho no formulário e o que só aparece como aviso (puro).
 * Regra: a IA só preenche campo VAZIO. Nome ou grupos que o coach já tem nunca são trocados sozinhos.
 */
import {
  findExistingExercise, identifyGroups, identifyUncertain, normalizeExerciseName,
  type ExistingExercise, type IdentifyResult,
} from './core';

export interface AiFormState { nome: string; grupos: string[] }

export interface AiHint<T extends ExistingExercise = ExistingExercise> {
  result: IdentifyResult | null;
  /** A IA não teve certeza: nada foi preenchido, só há opções para tocar. */
  uncertain: boolean;
  nome: string;
  grupos: string[];
  /** O nome/grupos entraram sozinhos no formulário (estavam vazios). */
  nomeFilled: boolean;
  gruposFilled: boolean;
  /** O formulário já tinha valor diferente: mostrar "Usar sugestão". */
  nomeOffer: boolean;
  gruposOffer: boolean;
  /** Exercício já cadastrado com o nome sugerido ("Já existe: X"). */
  exact: T | null;
  similar: T[];
  /** Nomes possíveis para tocar quando a IA não teve certeza. */
  options: string[];
}

const sameGroups = (a: readonly string[], b: readonly string[]) => {
  const key = (l: readonly string[]) => [...new Set(l.map(normalizeExerciseName))].sort().join('|');
  return key(a) === key(b);
};

export function planAiFill<T extends ExistingExercise>(
  form: AiFormState, result: IdentifyResult | null, others: readonly T[],
): { form: AiFormState; hint: AiHint<T> } {
  if (identifyUncertain(result)) {
    const options = [...new Set([result?.nome_exercicio ?? '', ...(result?.sugestoes ?? [])].filter(Boolean))];
    return {
      form,
      hint: { result, uncertain: true, nome: '', grupos: [], nomeFilled: false, gruposFilled: false, nomeOffer: false, gruposOffer: false, exact: null, similar: [], options },
    };
  }
  const r = result as IdentifyResult;
  const nome = r.nome_exercicio;
  const grupos = identifyGroups(r);
  const typed = form.nome.trim() !== '';
  const nomeFilled = !typed;
  const gruposFilled = form.grupos.length === 0 && grupos.length > 0;
  const match = findExistingExercise(nome, others);
  return {
    form: { nome: nomeFilled ? nome : form.nome, grupos: gruposFilled ? grupos : form.grupos },
    hint: {
      result: r, uncertain: false, nome, grupos, nomeFilled, gruposFilled,
      nomeOffer: typed && normalizeExerciseName(form.nome) !== normalizeExerciseName(nome),
      gruposOffer: form.grupos.length > 0 && grupos.length > 0 && !sameGroups(form.grupos, grupos),
      exact: match.exact, similar: match.similar, options: [],
    },
  };
}

/** Vale abrir o aviso? (exercício já existente cujo nome e grupos batem com a IA não precisa de aviso.) */
export const hintWorthShowing = (h: AiHint): boolean =>
  h.uncertain || h.nomeFilled || h.gruposFilled || h.nomeOffer || h.gruposOffer || !!h.exact;

export const CONFIDENCE_LABEL: Record<IdentifyResult['confianca'], string> = { alta: 'alta', media: 'média', baixa: 'baixa' };
