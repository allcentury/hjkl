// A tiny model of a Google Doc: text, an anchor and a head (caret), and the
// same primitives the extension sends to Docs. Paragraphs are split by "\n"
// and never wrap. Word jumps follow the configured EditorBehavior.
import type { Clipboard, EditorBehavior, Keys, ReplayKey, TextReader } from '../src/types';

const isSpace = (ch: string | undefined): boolean => ch === undefined || /\s/u.test(ch);

export class FakeDocs implements Keys, Clipboard, TextReader {
  text: string;
  anchor: number;
  head: number;
  clipboard = '';

  /** `spec` marks the caret with "|", e.g. "hello |world". */
  constructor(spec: string, private readonly behavior: EditorBehavior) {
    const caret = spec.indexOf('|');
    if (caret < 0) throw new Error('spec needs a | caret');
    this.text = spec.slice(0, caret) + spec.slice(caret + 1);
    this.anchor = this.head = caret;
  }

  /** The text with "|" at a collapsed caret, or [ ] around a selection. */
  show(): string {
    const [s, e] = this.range();
    if (s === e) return this.text.slice(0, s) + '|' + this.text.slice(s);
    return this.text.slice(0, s) + '[' + this.text.slice(s, e) + ']' + this.text.slice(e);
  }

  // ---- geometry ----
  private range(): [number, number] {
    return [Math.min(this.anchor, this.head), Math.max(this.anchor, this.head)];
  }
  private paraStartOf(p: number): number {
    return this.text.lastIndexOf('\n', p - 1) + 1;
  }
  private paraEndOf(p: number): number {
    const i = this.text.indexOf('\n', p);
    return i < 0 ? this.text.length : i;
  }
  private to(pos: number, select = false): void {
    this.head = Math.max(0, Math.min(this.text.length, pos));
    if (!select) this.anchor = this.head;
  }
  private collapse(toEnd: boolean): boolean {
    const [s, e] = this.range();
    if (s === e) return false;
    this.to(toEnd ? e : s);
    return true;
  }

  // ---- Keys ----
  left(select = false): void {
    if (!select && this.collapse(false)) return;
    this.to(this.head - 1, select);
  }
  right(select = false): void {
    if (!select && this.collapse(true)) return;
    this.to(this.head + 1, select);
  }
  up(select = false): void {
    const col = this.head - this.paraStartOf(this.head);
    const prevStart = this.paraStartOf(Math.max(0, this.paraStartOf(this.head) - 1));
    this.to(Math.min(prevStart + col, this.paraEndOf(prevStart)), select);
  }
  down(select = false): void {
    const col = this.head - this.paraStartOf(this.head);
    const nextStart = Math.min(this.text.length, this.paraEndOf(this.head) + 1);
    this.to(Math.min(nextStart + col, this.paraEndOf(nextStart)), select);
  }
  home(select = false): void {
    this.to(this.paraStartOf(this.head), select);
  }
  end(select = false): void {
    this.to(this.paraEndOf(this.head), select);
  }
  wordR(select = false): void {
    let j = this.head;
    if (this.behavior.wordStyle === 'start') {
      while (j < this.text.length && !isSpace(this.text[j])) j++;
      while (j < this.text.length && isSpace(this.text[j])) j++;
    } else {
      while (j < this.text.length && isSpace(this.text[j])) j++;
      while (j < this.text.length && !isSpace(this.text[j])) j++;
    }
    this.to(j, select);
  }
  wordL(select = false): void {
    let j = this.head;
    while (j > 0 && isSpace(this.text[j - 1])) j--;
    while (j > 0 && !isSpace(this.text[j - 1])) j--;
    this.to(j, select);
  }
  paraDown(select = false): void {
    const end = this.paraEndOf(this.head);
    if (this.behavior.paraStyle === 'start') this.to(end + 1, select);
    else this.to(this.head === end ? this.paraEndOf(Math.min(this.text.length, end + 1)) : end, select);
  }
  paraUp(select = false): void {
    const start = this.paraStartOf(this.head);
    this.to(this.head === start && start > 0 ? this.paraStartOf(start - 1) : start, select);
  }
  docStart(select = false): void {
    this.to(0, select);
  }
  docEnd(select = false): void {
    this.to(this.text.length, select);
  }
  pageUp(select = false): void {
    this.docStart(select);
  }
  pageDown(select = false): void {
    this.docEnd(select);
  }
  backspace(): void {
    const [s, e] = this.range();
    this.replace(s === e ? Math.max(0, s - 1) : s, e, '');
  }
  del(): void {
    const [s, e] = this.range();
    this.replace(s, s === e ? Math.min(this.text.length, e + 1) : e, '');
  }
  enter(): void {
    this.insertText('\n');
  }
  undo(): void {
    /* not modelled */
  }
  redo(): void {
    /* not modelled */
  }
  indent(): void {
    /* not modelled */
  }
  outdent(): void {
    /* not modelled */
  }
  find(): void {
    /* not modelled */
  }
  findNext(): void {
    /* not modelled */
  }
  findPrev(): void {
    /* not modelled */
  }
  send(key: ReplayKey): void {
    if (key === 'Backspace') this.backspace();
    else if (key === 'Delete') this.del();
    else if (key === 'Enter') this.enter();
    else this.insertText('\t');
  }

  // ---- Clipboard ----
  copy(): void {
    this.clipboard = this.selection();
  }
  paste(): void {
    this.insertText(this.clipboard);
  }
  insertText(t: string): void {
    const [s, e] = this.range();
    this.replace(s, e, t);
  }

  // ---- TextReader ----
  selection(): string {
    const [s, e] = this.range();
    return this.text.slice(s, e);
  }

  private replace(s: number, e: number, t: string): void {
    this.text = this.text.slice(0, s) + t + this.text.slice(e);
    this.to(s + t.length);
  }
}
