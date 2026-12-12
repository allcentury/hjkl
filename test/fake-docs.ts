// A tiny model of a Google Doc: text, an anchor and a head (caret), and the
// same primitives the extension sends to Docs. Paragraphs are split by "\n"
// and never wrap. Word jumps follow the configured EditorBehavior.
//
// It is also the document behind the browser fixture (e2e/fixtures/docs-page.ts),
// so the unit and interaction tests agree on how "Docs" reacts to each key.
import type { Clipboard, EditorBehavior, Keys, ReplayKey, TextReader } from '../src/types';

const isSpace = (ch: string | undefined): boolean => ch === undefined || /\s/u.test(ch);

interface Snapshot {
  readonly text: string;
  readonly caret: number;
}

export class FakeDocs implements Keys, Clipboard, TextReader {
  text: string;
  anchor: number;
  head: number;
  clipboard = '';
  /** Calls that have no effect on the text (find bar), in order. */
  readonly events: string[] = [];
  private readonly undoStack: Snapshot[] = [];
  private readonly redoStack: Snapshot[] = [];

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
    // lastIndexOf treats a negative start as 0, which would find a newline at 0.
    return p <= 0 ? 0 : this.text.lastIndexOf('\n', p - 1) + 1;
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
    this.restore(this.undoStack, this.redoStack);
  }
  redo(): void {
    this.restore(this.redoStack, this.undoStack);
  }
  /** Indent: a tab at the start of every paragraph the selection touches. */
  indent(): void {
    this.eachParagraph((start) => {
      this.splice(start, start, '\t');
      return 1;
    });
  }
  outdent(): void {
    this.eachParagraph((start) => {
      if (this.text[start] !== '\t') return 0;
      this.splice(start, start + 1, '');
      return -1;
    });
  }
  find(): void {
    this.events.push('find');
  }
  findNext(): void {
    this.events.push('findNext');
  }
  findPrev(): void {
    this.events.push('findPrev');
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
    this.checkpoint(s);
    this.text = this.text.slice(0, s) + t + this.text.slice(e);
    this.to(s + t.length);
  }

  // ---- history ----
  /** Every edit is one undo step; undo puts the caret where the edit started. */
  private checkpoint(caret: number): void {
    this.undoStack.push({ text: this.text, caret });
    this.redoStack.length = 0;
  }
  private restore(from: Snapshot[], to: Snapshot[]): void {
    const snap = from.pop();
    if (!snap) return;
    to.push({ text: this.text, caret: snap.caret });
    this.text = snap.text;
    this.to(snap.caret);
  }

  /** Run `fn` on the start of each paragraph in the selection; it returns the length change. */
  private eachParagraph(fn: (start: number) => number): void {
    const [s, e] = this.range();
    this.checkpoint(s);
    // A selection that ends at the very start of a paragraph doesn't touch it.
    const starts = [this.paraStartOf(s)];
    for (let p = this.paraEndOf(s) + 1; p < e; p = this.paraEndOf(p) + 1) starts.push(p);
    // Last first, so earlier starts stay valid; then shift the selection.
    let anchor = this.anchor;
    let head = this.head;
    for (const start of starts.reverse()) {
      const delta = fn(start);
      if (anchor >= start) anchor = Math.max(start, anchor + delta);
      if (head >= start) head = Math.max(start, head + delta);
    }
    this.anchor = anchor;
    this.head = head;
  }
  private splice(s: number, e: number, t: string): void {
    this.text = this.text.slice(0, s) + t + this.text.slice(e);
  }
}
