// Pure text logic for motions and text objects, run on one paragraph of text.
// `pos` is the index of the char under the normal-mode cursor (it may equal
// line.length when the cursor is at the end of the paragraph).

/** [start, end), as indexes into the line. */
export interface Range {
  readonly start: number;
  readonly end: number;
}

const enum Cls {
  Space,
  Punct,
  Word,
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;
const SPACE = /\s/u;

function cls(ch: string | undefined, big: boolean): Cls {
  if (ch === undefined || SPACE.test(ch)) return Cls.Space;
  if (big) return Cls.Word;
  return WORD_CHAR.test(ch) ? Cls.Word : Cls.Punct;
}

// ---- word motions ------------------------------------------------------------------

/** vim `w`: start of the next word, or null if there's none later in the line. */
export function nextWordStart(line: string, pos: number, big: boolean): number | null {
  let j = pos;
  const c = cls(line[j], big);
  if (c !== Cls.Space) while (j < line.length && cls(line[j], big) === c) j++;
  while (j < line.length && cls(line[j], big) === Cls.Space) j++;
  return j < line.length ? j : null;
}

/** vim `e`: last char of the current or next word (always moves), or null. */
export function wordEnd(line: string, pos: number, big: boolean): number | null {
  let j = pos + 1;
  while (j < line.length && cls(line[j], big) === Cls.Space) j++;
  if (j >= line.length) return null;
  const c = cls(line[j], big);
  while (j + 1 < line.length && cls(line[j + 1], big) === c) j++;
  return j;
}

/** vim `b`: start of the current or previous word (always moves), or null. */
export function prevWordStart(line: string, pos: number, big: boolean): number | null {
  let j = pos - 1;
  while (j >= 0 && cls(line[j], big) === Cls.Space) j--;
  if (j < 0) return null;
  const c = cls(line[j], big);
  while (j - 1 >= 0 && cls(line[j - 1], big) === c) j--;
  return j;
}

// ---- text objects ------------------------------------------------------------------

function extendOverSpace(line: string, range: Range): Range {
  let end = range.end;
  while (end < line.length && cls(line[end], false) === Cls.Space) end++;
  if (end > range.end) return { start: range.start, end };
  let start = range.start;
  while (start > 0 && cls(line[start - 1], false) === Cls.Space) start--;
  return { start, end };
}

/** iw / aw / iW / aW */
export function wordObject(line: string, pos: number, around: boolean, big: boolean): Range | null {
  if (pos >= line.length) return null;
  const c = cls(line[pos], big);
  let start = pos;
  let end = pos + 1;
  while (start > 0 && cls(line[start - 1], big) === c) start--;
  while (end < line.length && cls(line[end], big) === c) end++;
  if (!around) return { start, end };
  if (c === Cls.Space) {
    // aw on whitespace: the whitespace plus the following word
    const next = cls(line[end], big);
    while (end < line.length && cls(line[end], big) === next && next !== Cls.Space) end++;
    return { start, end };
  }
  return extendOverSpace(line, { start, end });
}

/** Docs turns straight quotes into curly ones as you type, so treat them alike. */
const CURLY: Readonly<Record<string, RegExp | undefined>> = { '"': /[“”]/gu, "'": /[‘’]/gu };

/** i" / a" (and ' and `). Like vim, looks forward in the line if the cursor isn't inside a pair. */
export function quoteObject(text: string, pos: number, quote: string, around: boolean): Range | null {
  const curly = CURLY[quote];
  const line = curly ? text.replace(curly, quote) : text;
  const quotes: number[] = [];
  for (let i = 0; i < line.length; i++) {
    if (line[i] === quote && line[i - 1] !== '\\') quotes.push(i);
  }
  let pair: readonly [number, number] | null = null;
  const onQuote = quotes.indexOf(pos);
  if (onQuote >= 0) {
    const mate = quotes[onQuote % 2 === 0 ? onQuote + 1 : onQuote - 1];
    if (mate !== undefined) pair = onQuote % 2 === 0 ? [pos, mate] : [mate, pos];
  } else {
    for (let i = 0; i + 1 < quotes.length; i += 2) {
      const s = quotes[i];
      const e = quotes[i + 1];
      if (s === undefined || e === undefined) break;
      if (s < pos && pos < e) {
        pair = [s, e];
        break;
      }
      if (s > pos) {
        pair ??= [s, e];
        break;
      }
    }
  }
  if (!pair) return null;
  const [s, e] = pair;
  return around ? extendOverSpace(line, { start: s, end: e + 1 }) : { start: s + 1, end: e };
}

/** i( / a( and friends. The pair must surround the cursor (or the cursor must be on one of its brackets). */
export function bracketObject(line: string, pos: number, open: string, close: string, around: boolean): Range | null {
  let o = -1;
  let depth = 0;
  for (let j = line[pos] === close ? pos - 1 : pos; j >= 0; j--) {
    if (line[j] === close) depth++;
    else if (line[j] === open) {
      if (depth === 0) {
        o = j;
        break;
      }
      depth--;
    }
  }
  if (o < 0) return null;
  let c = -1;
  depth = 0;
  for (let j = o + 1; j < line.length; j++) {
    if (line[j] === open) depth++;
    else if (line[j] === close) {
      if (depth === 0) {
        c = j;
        break;
      }
      depth--;
    }
  }
  if (c < 0) return null;
  return around ? { start: o, end: c + 1 } : { start: o + 1, end: c };
}

const BRACKETS: Readonly<Record<string, readonly [string, string] | undefined>> = {
  '(': ['(', ')'],
  ')': ['(', ')'],
  b: ['(', ')'],
  '[': ['[', ']'],
  ']': ['[', ']'],
  '{': ['{', '}'],
  '}': ['{', '}'],
  B: ['{', '}'],
  '<': ['<', '>'],
  '>': ['<', '>'],
};

/** Whether `ch` names a text object this module can find in a line. */
export function isLineTextObject(ch: string): boolean {
  return ch === 'w' || ch === 'W' || ch === '"' || ch === "'" || ch === '`' || BRACKETS[ch] !== undefined;
}

export function textObject(line: string, pos: number, around: boolean, ch: string): Range | null {
  if (ch === 'w' || ch === 'W') return wordObject(line, pos, around, ch === 'W');
  if (ch === '"' || ch === "'" || ch === '`') return quoteObject(line, pos, ch, around);
  const pair = BRACKETS[ch];
  return pair ? bracketObject(line, pos, pair[0], pair[1], around) : null;
}

// ---- reading helpers -----------------------------------------------------------------

/** Docs may hand back \r\n; the caret steps over a paragraph break as one char. */
export const normalizeNewlines = (t: string): string => t.replace(/\r\n?/gu, '\n');
export const firstLine = (t: string): string => normalizeNewlines(t).split('\n')[0] ?? '';
export const lastLine = (t: string): string => normalizeNewlines(t).split('\n').pop() ?? '';
