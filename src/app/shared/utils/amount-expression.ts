import { MAX_AMOUNT } from './validators';

/**
 * Quick Add's sums (v14.2, R53 AC2, design §25.7): "120+45" → 165. Numbers and + − × ÷ only; × and ÷ before
 * + and −; no brackets. A tiny tokenizer + two-level parser — never `eval` / `Function` (the CSP forbids them, and
 * they would run any text typed into the field).
 *
 * The text uses the pad's signs (− × ÷); "-", "*", "x" and "/" from a keyboard are read as the same.
 */

/** Operators as shown on the pad and in the field. */
export const OPERATORS = ['+', '−', '×', '÷'] as const;
export type Operator = (typeof OPERATORS)[number];

export type AmountResult =
  /** Not a finished sum yet ("", "12+", "12.") — no "=" line, Save disabled, no message. */
  | { kind: 'incomplete' }
  /** Can't be read or not allowed — Save disabled, the message says why. */
  | { kind: 'invalid'; message: string }
  /** `hasOperator`: show "= ₹165" under the field. */
  | { kind: 'ok'; value: number; hasOperator: boolean };

const KEYBOARD_SIGNS: Record<string, Operator> = { '-': '−', '*': '×', x: '×', X: '×', '/': '÷' };

/** Keyboard / pasted text → the pad's characters; anything else (letters, spaces, ₹, commas) is dropped. */
export function normaliseExpression(text: string): string {
  let out = '';
  for (const ch of text) {
    if (/[0-9.]/.test(ch) || (OPERATORS as readonly string[]).includes(ch)) out += ch;
    else if (KEYBOARD_SIGNS[ch]) out += KEYBOARD_SIGNS[ch];
  }
  return out;
}

type Token = { num: number; text: string } | { op: Operator };

function tokenize(expr: string): Token[] | 'incomplete' | 'invalid' {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if ((OPERATORS as readonly string[]).includes(ch)) {
      // Two signs in a row, or a sign first, is never a finished sum ("−5" has no meaning for an expense).
      if (!tokens.length || 'op' in tokens[tokens.length - 1]) return 'invalid';
      tokens.push({ op: ch as Operator });
      i++;
      continue;
    }
    let j = i;
    while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
    const text = expr.slice(i, j);
    if (!text) return 'invalid';
    if ((text.match(/\./g) ?? []).length > 1) return 'invalid'; // "1..2", "1.2.3"
    if (text === '.') return 'incomplete';
    tokens.push({ num: Number(text), text });
    i = j;
  }
  if (!tokens.length) return 'incomplete';
  const last = tokens[tokens.length - 1];
  if ('op' in last) return 'incomplete'; // "12+": still typing
  if (last.text.endsWith('.')) return 'incomplete'; // "0." on the way to "0.5"
  if (tokens.length === 1 && last.num === 0) return 'incomplete'; // a lone 0: nothing typed yet, no telling-off
  return tokens;
}

/** Two decimals at most in each number typed (paise) — R1 AC2 / NFR4b, same rule as the form. */
function tooManyDecimals(text: string): boolean {
  const dot = text.indexOf('.');
  return dot >= 0 && text.length - dot - 1 > 2;
}

/** Reads the sum and applies the R1 amount rules (> 0, ≤ ₹100 crore). The result is rounded to paise. */
export function evaluateAmount(expr: string): AmountResult {
  const tokens = tokenize(expr);
  if (tokens === 'incomplete') return { kind: 'incomplete' };
  if (tokens === 'invalid') return { kind: 'invalid', message: 'Check the amount' };
  if (tokens.some((t) => 'num' in t && tooManyDecimals(t.text))) {
    return { kind: 'invalid', message: 'Use at most 2 decimals (paise)' };
  }

  // Level 1: × and ÷ fold into terms; level 2: + and − add the terms up.
  const terms: { sign: 1 | -1; value: number }[] = [];
  let sign: 1 | -1 = 1;
  let term = (tokens[0] as { num: number }).num;
  for (let k = 1; k < tokens.length; k += 2) {
    const op = (tokens[k] as { op: Operator }).op;
    const next = (tokens[k + 1] as { num: number }).num;
    if (op === '×') term *= next;
    else if (op === '÷') {
      if (next === 0) return { kind: 'invalid', message: 'Can’t divide by 0' };
      term /= next;
    } else {
      terms.push({ sign, value: term });
      sign = op === '+' ? 1 : -1;
      term = next;
    }
  }
  terms.push({ sign, value: term });
  const total = terms.reduce((sum, t) => sum + t.sign * t.value, 0);
  const value = Math.round((total + Number.EPSILON) * 100) / 100;
  if (!Number.isFinite(value)) return { kind: 'invalid', message: 'Check the amount' };
  if (value <= 0) return { kind: 'invalid', message: 'Amount must be greater than 0' };
  if (value > MAX_AMOUNT) return { kind: 'invalid', message: 'Amount is too large (max ₹100 crore)' };
  return { kind: 'ok', value, hasOperator: tokens.length > 1 };
}

/**
 * One pad key applied to the text — the pad keeps obvious mistakes out instead of complaining later:
 * a second "." in a number, a third decimal, a sign first or two signs in a row (the new one replaces the old).
 */
export function applyKey(expr: string, key: string): string {
  const last = expr.slice(-1);
  const isOp = (c: string) => (OPERATORS as readonly string[]).includes(c);
  const currentNumber = expr.split(/[+−×÷]/).pop() ?? '';
  if (isOp(key)) {
    if (!expr) return expr;
    return isOp(last) ? expr.slice(0, -1) + key : expr + key;
  }
  if (key === '.') {
    if (currentNumber.includes('.')) return expr;
    return expr + (currentNumber ? '.' : '0.');
  }
  if (/^[0-9]$/.test(key)) {
    const dot = currentNumber.indexOf('.');
    if (dot >= 0 && currentNumber.length - dot - 1 >= 2) return expr; // paise: 2 decimals at most
    if (currentNumber === '0') return expr.slice(0, -1) + key; // "05" → "5"
    return expr + key;
  }
  return expr;
}
