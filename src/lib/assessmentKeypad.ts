/** Teclas do teclado numérico da avaliação. Valor guardado com ponto (ex.: "12.5"). */
export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | ',' | 'back' | 'clear' | 'next' | 'done';

const MAX_LEN = 7;

export function applyKeypadKey(value: string, key: KeypadKey): string {
  const cur = String(value ?? '').replace(/,/g, '.');
  if (key === 'back') return cur.slice(0, -1);
  if (key === 'clear') return '';
  if (key === 'next' || key === 'done') return cur;
  if (key === ',') {
    if (cur.includes('.')) return cur;
    return cur === '' ? '0.' : `${cur}.`;
  }
  if (cur.length >= MAX_LEN) return cur;
  if (cur === '0') return key; // "0" + "5" vira "5"
  return cur + key;
}
