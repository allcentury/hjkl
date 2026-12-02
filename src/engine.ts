// The vim engine: modes, count/operator/motion parsing, text objects, visual
// modes, the register and dot-repeat. It only talks to Docs through the
// injected Keys and Clipboard, so it is testable without a browser.
//
// Model: a vim "line" (dd, yy, cc, o, O, J, V, linewise j/k) is a Docs
// *paragraph*. Plain j/k, 0 and $ move by *visual* line, like gj/gk with wrap.
// The normal-mode cursor is the character just after the Docs caret.
import type {
  Clipboard,
  DisplayMode,
  EditorBehavior,
  Keys,
  Mode,
  MotionContext,
  Operator,
  RegisterKind,
  ReplayKey,
  StatusView,
  TextReader,
} from './types';
import {
  firstLine,
  isLineTextObject,
  lastLine,
  nextWordStart,
  normalizeNewlines,
  prevWordStart,
  textObject,
  wordEnd,
} from './text';

interface Motion {
  readonly run: (n: number, select: boolean, ctx: MotionContext) => void;
  /** Under an operator, acts on whole paragraphs. */
  readonly linewise?: true;
  /** Rough direction, used to decide where the caret lands when leaving visual mode. */
  readonly dir: 1 | -1;
}

type LinewiseTarget = 'line' | 'j' | 'k' | 'gg' | 'G';
type TextObjectKind = 'i' | 'a';
type FindKind = 'f' | 'F' | 't' | 'T';
type Pending = 'g' | 'r' | TextObjectKind | FindKind;

interface Find {
  readonly kind: FindKind;
  readonly ch: string;
}

/** A recordable change. Returns false if it found nothing to act on (so `c` shouldn't enter insert mode). */
type ChangeFn = () => boolean | undefined;

interface Change {
  readonly fn: ChangeFn;
  /** Keys typed in insert mode after `fn`, or null if the change doesn't insert. */
  readonly keys: string[] | null;
}

export interface EngineDeps {
  readonly keys: Keys;
  readonly clip: Clipboard;
  readonly behavior: EditorBehavior;
  /** Needed for f/F/t/T; without it those keys do nothing. */
  readonly text?: TextReader;
  readonly view?: StatusView;
}

const OPERATORS: readonly Operator[] = ['d', 'c', 'y', '>', '<'];
const REPLAY_KEYS: readonly ReplayKey[] = ['Backspace', 'Enter', 'Delete', 'Tab'];
const ESCAPES: readonly string[] = ['Escape', 'C-[', 'C-c'];

const isOperator = (k: string): k is Operator => (OPERATORS as readonly string[]).includes(k);
const isReplayKey = (k: string): k is ReplayKey => (REPLAY_KEYS as readonly string[]).includes(k);
const isTextObjectKind = (k: string): k is TextObjectKind => k === 'i' || k === 'a';
const isFindKind = (k: string): k is FindKind => k === 'f' || k === 'F' || k === 't' || k === 'T';
const REVERSE: Readonly<Record<FindKind, FindKind>> = { f: 'F', F: 'f', t: 'T', T: 't' };

function times(n: number, f: () => void): void {
  for (let i = 0; i < n; i++) f();
}

const num = (s: string): number => (s === '' ? 1 : parseInt(s, 10));
const isCountDigit = (k: string, current: string): boolean => /^[1-9]$/.test(k) || (k === '0' && current !== '');

export class VimEngine {
  mode: Mode = 'normal';
  enabled = true;
  count = '';
  op: Operator | null = null;
  opCount = '';
  pending: Pending | null = null;
  register: RegisterKind = 'char';
  /** The last linewise yank's text, for linePaste 'split' editors. */
  private lineText: string | null = null;
  private lineCount = 1;
  /** V-mode: paragraphs from the anchor (+ down, - up). */
  vline = 0;

  private vdir: 1 | -1 = 1;
  private lastChange: Change | null = null;
  private recording: string[] | null = null;
  private replaying = false;
  private lastFind: Find | null = null;

  private readonly k: Keys;
  private readonly clip: Clipboard;
  private readonly behavior: EditorBehavior;
  private readonly text: TextReader | undefined;
  private readonly view: StatusView | undefined;
  private readonly motions: Readonly<Record<string, Motion | undefined>>;
  private readonly commands: Readonly<Record<string, ((n: number) => void) | undefined>>;

  constructor(deps: EngineDeps) {
    this.k = deps.keys;
    this.clip = deps.clip;
    this.behavior = deps.behavior;
    this.text = deps.text;
    this.view = deps.view;
    this.motions = this.buildMotions();
    this.commands = this.buildCommands();
  }

  // ---- public API --------------------------------------------------------------

  /** Feed one normalized key ('a', 'G', '$', 'Escape', 'C-r', ...) in a non-insert mode. */
  feed(key: string): void {
    if (this.mode === 'visual' || this.mode === 'vline') this.feedVisual(key);
    else if (ESCAPES.includes(key)) this.resetPending();
    else this.feedNormal(key);
    this.render();
  }

  /** Note a key typed in insert mode, for dot-repeat. */
  recordInsertKey(key: string): void {
    if (!this.recording) return;
    if (key.length === 1 || isReplayKey(key)) this.recording.push(key);
    else if (key.startsWith('Arrow')) {
      // Like vim: moving the caret starts a fresh insert, so '.' repeats only what comes after it.
      const fresh: Change = { fn: () => undefined, keys: [] };
      this.lastChange = fresh;
      this.recording = fresh.keys;
    }
  }

  exitInsert(): void {
    const typed = this.recording !== null && this.recording.length > 0;
    this.recording = null;
    if (typed) this.k.left();
    this.setMode('normal');
  }

  toggle(): void {
    this.enabled = !this.enabled;
    if (this.enabled) this.setMode('normal');
    else this.render();
  }

  render(): void {
    const display: DisplayMode = this.enabled ? this.mode : 'off';
    this.view?.render(display, this.count + (this.op ?? '') + this.opCount + (this.pending ?? ''));
  }

  // ---- composite movements -----------------------------------------------------

  /** To the start of the next paragraph (or the end of the doc). */
  private lineFwd(select: boolean): void {
    this.k.paraDown(select);
    if (this.behavior.paraStyle === 'end') this.k.right(select);
  }

  /** To the start of the current paragraph, whichever way Para+Down behaves. */
  private paraStart(): void {
    this.lineFwd(false);
    this.k.paraUp();
  }

  /** To the end of the current paragraph (before its newline). */
  private paraEnd(): void {
    if (this.behavior.paraStyle === 'end') {
      this.paraStart();
      this.k.paraDown();
    } else {
      this.lineFwd(false);
      this.k.left(); // NB: one short in the doc's last paragraph
    }
  }

  private wordForward(select: boolean): void {
    if (this.behavior.wordStyle === 'end') {
      // end of this word -> end of next word -> start of next word
      this.k.wordR(select);
      this.k.wordR(select);
      this.k.wordL(select);
    } else {
      this.k.wordR(select);
    }
  }

  private wordEnd(select: boolean, ctx: MotionContext): void {
    this.k.right(select);
    this.k.wordR(select);
    if (this.behavior.wordStyle === 'start') this.k.left(select); // drop the space before the next word
    if (ctx === 'move') this.k.left(select); // sit ON the last char, like vim
  }

  private moveBy(delta: number, select: boolean): void {
    times(Math.abs(delta), () => {
      if (delta > 0) this.k.right(select);
      else this.k.left(select);
    });
  }

  // ---- reading text ----------------------------------------------------------------
  // Each read selects to the edge of the paragraph, reads the selection, and puts
  // the caret back. They return null when there's no reader or Docs won't share.

  /** From the caret to the end of its paragraph. `[0]` is the char under the cursor. */
  private readAfter(): string | null {
    if (!this.text) return null;
    this.k.paraDown(true);
    const t = this.text.selection();
    if (t !== '') this.k.left(); // collapse back to the start (nothing to collapse if empty)
    return t === null ? null : firstLine(t);
  }

  /** From the start of the caret's paragraph to the caret. */
  private readBefore(): string | null {
    if (!this.text) return null;
    this.k.paraUp(true);
    const t = this.text.selection();
    if (t !== '') this.k.right(); // collapse back to the end
    return t === null ? null : lastLine(t);
  }

  /**
   * Visual mode: the text after the selection's head, restoring the selection.
   * Only for forward selections, where the head is the end Shift+arrows extend.
   */
  private readAfterHead(): string | null {
    if (!this.text || this.vdir < 0) return null;
    const s0 = this.text.selection();
    if (s0 === null) return null;
    this.k.paraDown(true);
    const s1 = normalizeNewlines(this.text.selection() ?? s0);
    const base = normalizeNewlines(s0);
    times(s1.length - base.length, () => {
      this.k.left(true);
    });
    return firstLine(s1.slice(base.length));
  }

  /**
   * w / b / e (and W / B / E). Uses the paragraph's text when it can be read,
   * and Docs' own word jumps for whatever crosses into another paragraph.
   */
  private wordMotion(kind: 'w' | 'b' | 'e', big: boolean, n: number, select: boolean, ctx: MotionContext): void {
    let remaining = n;
    const line = ctx === 'visual' ? null : kind === 'b' ? this.readBefore() : this.readAfter();
    if (line !== null) {
      const origin = kind === 'b' ? line.length : 0;
      let pos = origin;
      for (; remaining > 0; remaining--) {
        const next =
          kind === 'w' ? nextWordStart(line, pos, big) : kind === 'e' ? wordEnd(line, pos, big) : prevWordStart(line, pos, big);
        if (next === null) break;
        pos = next;
      }
      if (remaining > 0 && kind === 'w' && ctx === 'op') {
        pos = line.length; // like vim, dw on the last word stops at the end of the line
        remaining = 0;
      }
      let delta = pos - origin;
      if (kind === 'e' && ctx === 'op' && pos !== origin) delta++; // e is inclusive
      this.moveBy(delta, select);
      if (remaining === 0) return;
    }
    times(remaining, () => {
      if (kind === 'w') this.wordForward(select);
      else if (kind === 'b') this.k.wordL(select);
      else this.wordEnd(select, ctx);
    });
  }

  // ---- f / F / t / T ---------------------------------------------------------------

  /**
   * Move to the nth match of a find within the paragraph. Returns the number of
   * chars moved, or null (without moving) if there's no match or no text.
   * `repeat` (for ; and ,) makes t/T skip a match right next to the cursor.
   */
  private findChar(find: Find, n: number, select: boolean, ctx: MotionContext, repeat = false): number | null {
    const forward = find.kind === 'f' || find.kind === 't';
    const till = find.kind === 't' || find.kind === 'T';
    const visualMode = ctx === 'visual';
    // Backward finds in visual mode would need the text before the head; not supported yet.
    const text = forward ? (visualMode ? this.readAfterHead() : this.readAfter()) : visualMode ? null : this.readBefore();
    if (text === null) return null;
    // In visual mode the head char sits *before* the caret rather than after it.
    const visual = ctx === 'visual' ? 1 : 0;
    const skip = till && repeat ? 1 : 0;

    let idx: number;
    if (forward) {
      idx = skip - visual; // the first search starts at idx + 1
      for (let i = 0; i < n; i++) {
        idx = text.indexOf(find.ch, idx + 1);
        if (idx < 0) return null;
      }
    } else {
      idx = text.length - visual - skip;
      for (let i = 0; i < n; i++) {
        idx = idx <= 0 ? -1 : text.lastIndexOf(find.ch, idx - 1);
        if (idx < 0) return null;
      }
    }
    const tillAdj = till ? 1 : 0;
    const steps = forward
      ? idx + (ctx === 'move' ? 0 : 1) - tillAdj
      : text.length - idx - visual - tillAdj;
    times(steps, () => {
      if (forward) this.k.right(select);
      else this.k.left(select);
    });
    if (!repeat) this.lastFind = find;
    return Math.max(0, steps);
  }

  /** ; (same direction) and , (reversed). */
  private repeatFind(reverse: boolean, n: number, select: boolean, ctx: MotionContext): number | null {
    const last = this.lastFind;
    if (!last) return null;
    const find: Find = reverse ? { kind: REVERSE[last.kind], ch: last.ch } : last;
    return this.findChar(find, n, select, ctx, true);
  }

  private runOpFind(op: Operator, n: number, find: Find | 'repeat' | 'reverse'): void {
    this.change(() => {
      const steps =
        find === 'repeat' || find === 'reverse'
          ? this.repeatFind(find === 'reverse', n, true, 'op')
          : this.findChar(find, n, true, 'op');
      if (steps === null) return false;
      if (steps > 0) this.applyOp(op, false); // never Backspace an empty selection
      return true;
    }, op === 'c');
  }

  // ---- motions -------------------------------------------------------------------

  private buildMotions(): Record<string, Motion> {
    const k = this.k;
    const h: Motion = { run: (n, s) => { times(n, () => { k.left(s); }); }, dir: -1 };
    const l: Motion = { run: (n, s) => { times(n, () => { k.right(s); }); }, dir: 1 };
    const j: Motion = { run: (n, s) => { times(n, () => { k.down(s); }); }, linewise: true, dir: 1 };
    const word = (kind: 'w' | 'b' | 'e', big: boolean): Motion => ({
      run: (n, s, ctx) => { this.wordMotion(kind, big, n, s, ctx); },
      dir: kind === 'b' ? -1 : 1,
    });
    const w = word('w', false);
    const b = word('b', false);
    const e = word('e', false);
    const home: Motion = { run: (_n, s) => { k.home(s); }, dir: -1 };
    const pageDown: Motion = { run: (n, s) => { times(n, () => { k.pageDown(s); }); }, dir: 1 };
    const pageUp: Motion = { run: (n, s) => { times(n, () => { k.pageUp(s); }); }, dir: -1 };
    return {
      h, l, j, w, b, e,
      k: { run: (n, s) => { times(n, () => { k.up(s); }); }, linewise: true, dir: -1 },
      W: word('w', true), B: word('b', true), E: word('e', true),
      ' ': l, Backspace: h, Enter: j,
      '0': home, '^': home,
      $: {
        run: (n, s, ctx) => {
          times(n - 1, () => { k.down(s); });
          k.end(s);
          if (ctx === 'move') k.left(s);
        },
        dir: 1,
      },
      gg: { run: (_n, s) => { k.docStart(s); }, linewise: true, dir: -1 },
      G: { run: (_n, s) => { k.docEnd(s); }, linewise: true, dir: 1 },
      '{': { run: (n, s) => { times(n, () => { k.paraUp(s); }); }, dir: -1 },
      '}': { run: (n, s) => { times(n, () => { this.lineFwd(s); }); }, dir: 1 },
      'C-d': pageDown, 'C-u': pageUp,
      ';': { run: (n, s, ctx) => { this.repeatFind(false, n, s, ctx); }, dir: 1 },
      ',': { run: (n, s, ctx) => { this.repeatFind(true, n, s, ctx); }, dir: -1 },
    };
  }

  /** Select whole paragraphs for a linewise operator. 'line' = doubled operator (dd, yy, cc, >>). */
  private selectLinewise(target: LinewiseTarget, n: number): void {
    this.paraStart();
    switch (target) {
      case 'line':
        times(n, () => { this.lineFwd(true); });
        break;
      case 'j':
        times(n + 1, () => { this.lineFwd(true); });
        break;
      case 'k':
        this.lineFwd(false);
        times(n + 1, () => { this.k.paraUp(true); });
        break;
      case 'gg':
        this.lineFwd(false);
        this.k.docStart(true);
        break;
      case 'G':
        this.k.docEnd(true);
        break;
    }
  }

  /**
   * Select a text object. Returns what was selected: 'empty' for an object with
   * nothing inside (like i" on ""), or null if it wasn't found.
   */
  private selectTextObject(kind: TextObjectKind, ch: string): RegisterKind | 'empty' | null {
    if (ch === 'p') {
      this.paraStart();
      this.lineFwd(true);
      if (kind === 'i') this.k.left(true);
      return kind === 'a' ? 'line' : 'char';
    }
    if (!isLineTextObject(ch)) return null;
    const before = this.readBefore();
    const after = before === null ? null : this.readAfter();
    if (before === null || after === null) {
      return ch === 'w' || ch === 'W' ? this.selectWordViaDocs(kind) : null;
    }
    const range = textObject(before + after, before.length, kind === 'a', ch);
    if (!range) return null;
    this.moveBy(range.start - before.length, false);
    this.moveBy(range.end - range.start, true);
    return range.end > range.start ? 'char' : 'empty';
  }

  /** iw / aw from Docs' word jumps, for when the text can't be read. */
  private selectWordViaDocs(kind: TextObjectKind): RegisterKind {
    this.k.right();
    this.k.wordL(); // start of the word under the cursor
    if (kind === 'a') {
      this.wordForward(true);
    } else {
      this.k.wordR(true);
      if (this.behavior.wordStyle === 'start') this.k.left(true);
    }
    return 'char';
  }

  // ---- state helpers ---------------------------------------------------------------

  private resetPending(): void {
    this.count = '';
    this.op = null;
    this.opCount = '';
    this.pending = null;
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.resetPending();
    this.render();
  }

  // ---- operators ---------------------------------------------------------------------

  /** Copy the selection into the register (the clipboard). */
  private yank(linewise: boolean): void {
    this.clip.copy();
    this.register = linewise ? 'line' : 'char';
    // Keep the lines' text (without the final newline): 'split' editors paste
    // it as text, and every editor needs the line count to land on the first.
    this.lineText = linewise ? (this.text?.selection()?.replace(/\r?\n$/u, '') ?? null) : null;
    this.lineCount = this.lineText?.split('\n').length ?? 1;
  }

  private applyOp(op: Operator, linewise: boolean): void {
    switch (op) {
      case 'y':
        this.yank(linewise);
        this.k.left();
        break;
      case 'd':
        this.yank(linewise);
        this.k.backspace();
        break;
      case 'c':
        this.yank(linewise);
        this.k.backspace();
        if (linewise) {
          this.k.enter();
          this.k.left();
        }
        break;
      case '>':
        this.k.indent();
        this.k.left();
        break;
      case '<':
        this.k.outdent();
        this.k.left();
        break;
    }
  }

  /** Record a change for '.', run it, and enter insert mode if it's that kind. */
  private change(fn: ChangeFn, entersInsert = false): void {
    const record: Change = { fn, keys: entersInsert ? [] : null };
    if (!this.replaying) this.lastChange = record;
    const acted = fn() !== false;
    if (entersInsert && acted && !this.replaying) {
      this.setMode('insert');
      this.recording = record.keys;
    }
  }

  private runOpMotion(op: Operator, motionKey: string, n: number): void {
    const key = op === 'c' && (motionKey === 'w' || motionKey === 'W') ? 'e' : motionKey; // cw == ce
    const m = this.motions[key];
    if (!m) return;
    this.change(() => {
      if (m.linewise && (key === 'j' || key === 'k' || key === 'gg' || key === 'G' || key === 'Enter')) {
        this.selectLinewise(key === 'Enter' ? 'j' : key, n);
        this.applyOp(op, true);
      } else {
        m.run(n, true, 'op');
        this.applyOp(op, false);
      }
    }, op === 'c');
  }

  private runOpLine(op: Operator, n: number): void {
    this.change(() => {
      this.selectLinewise('line', n);
      this.applyOp(op, true);
    }, op === 'c');
  }

  private runOpTextObject(op: Operator, kind: TextObjectKind, ch: string): void {
    this.change(() => {
      const selected = this.selectTextObject(kind, ch);
      if (selected === null) return false;
      if (selected !== 'empty') this.applyOp(op, selected === 'line');
      return true;
    }, op === 'c');
  }

  // ---- normal-mode commands ------------------------------------------------------------

  private paste(after: boolean, n: number): void {
    if (this.register === 'char') {
      times(n, () => {
        if (after) this.k.right();
        this.clip.paste();
      });
      return;
    }
    if (this.behavior.linePaste === 'split' && this.lineText !== null) {
      this.pasteLinesSplit(Array<string>(n).fill(this.lineText).join('\n'), after);
      return;
    }
    if (after) this.lineFwd(false);
    else this.paraStart();
    times(n, () => {
      this.clip.paste();
    });
    // vim leaves the cursor on the first pasted line
    times(n * this.lineCount, () => {
      this.k.paraUp();
    });
  }

  /** Open a paragraph below (or above) this one and type the lines into it. */
  private pasteLinesSplit(lines: string, after: boolean): void {
    if (after) {
      this.paraEnd();
      this.k.enter();
    } else {
      this.paraStart();
      this.k.enter();
      this.k.left(); // into the new empty paragraph above
    }
    this.clip.insertText(lines);
    // From the end of the pasted text back to its first line.
    times(lines.split('\n').length, () => {
      this.k.paraUp();
    });
  }

  private enterVisual(): void {
    this.k.right(true);
    this.vdir = 1;
    this.setMode('visual');
  }

  private enterVline(): void {
    this.paraStart();
    this.lineFwd(true);
    this.vline = 0;
    this.setMode('vline');
  }

  private buildCommands(): Record<string, (n: number) => void> {
    const k = this.k;
    const deleteChars = (n: number, forward: boolean): void => {
      times(n, () => { if (forward) k.right(true); else k.left(true); });
      this.applyOp('d', false);
    };
    return {
      i: () => { this.change(() => undefined, true); },
      a: () => { this.change(() => { k.right(); }, true); },
      I: () => { this.change(() => { k.home(); }, true); },
      A: () => { this.change(() => { k.end(); }, true); },
      o: () => { this.change(() => { this.paraEnd(); k.enter(); }, true); },
      O: () => { this.change(() => { this.paraStart(); k.enter(); k.up(); }, true); },
      x: (n) => { this.change(() => { deleteChars(n, true); }); },
      X: (n) => { this.change(() => { deleteChars(n, false); }); },
      s: (n) => { this.change(() => { deleteChars(n, true); }, true); },
      S: (n) => { this.runOpLine('c', n); },
      C: (n) => { this.runOpMotion('c', '$', n); },
      D: (n) => { this.runOpMotion('d', '$', n); },
      Y: (n) => { this.runOpLine('y', n); },
      p: (n) => { this.change(() => { this.paste(true, n); }); },
      P: (n) => { this.change(() => { this.paste(false, n); }); },
      J: (n) => {
        this.change(() => {
          times(Math.max(1, n - 1), () => {
            this.paraEnd();
            k.del();
            this.clip.insertText(' ');
          });
        });
      },
      u: (n) => { times(n, () => { k.undo(); }); },
      'C-r': (n) => { times(n, () => { k.redo(); }); },
      '.': (n) => { this.repeat(n); },
      v: () => { this.enterVisual(); },
      V: () => { this.enterVline(); },
      '/': () => { k.find(); },
      '?': () => { k.find(); },
      n: (n) => { times(n, () => { k.findNext(); }); },
      N: (n) => { times(n, () => { k.findPrev(); }); },
    };
  }

  private replaceChar(ch: string, n: number): void {
    this.change(() => {
      times(n, () => { this.k.right(true); });
      this.clip.insertText(ch.repeat(n));
      this.k.left();
    });
  }

  private repeat(n: number): void {
    const lc = this.lastChange;
    if (!lc) return;
    this.replaying = true;
    try {
      times(n, () => {
        lc.fn();
        if (lc.keys) {
          this.replayInsert(lc.keys);
          if (lc.keys.length > 0) this.k.left();
        }
      });
    } finally {
      this.replaying = false;
    }
  }

  private replayInsert(keys: readonly string[]): void {
    let buf = '';
    const flush = (): void => {
      if (buf !== '') this.clip.insertText(buf);
      buf = '';
    };
    for (const key of keys) {
      if (isReplayKey(key)) {
        flush();
        this.k.send(key);
      } else {
        buf += key;
      }
    }
    flush();
  }

  // ---- key dispatch ----------------------------------------------------------------------

  private feedNormal(input: string): void {
    let key = input;
    switch (this.pending) {
      case 'r': {
        const n = num(this.count);
        this.resetPending();
        if (key.length === 1) this.replaceChar(key, n);
        return;
      }
      case 'f':
      case 'F':
      case 't':
      case 'T': {
        const find: Find = { kind: this.pending, ch: key };
        const n = num(this.count) * num(this.opCount);
        const op = this.op;
        this.resetPending();
        if (key.length !== 1) return;
        if (op) this.runOpFind(op, n, find);
        else this.findChar(find, n, false, 'move');
        return;
      }
      case 'i':
      case 'a': {
        const kind = this.pending;
        const op = this.op;
        this.resetPending();
        if (op) this.runOpTextObject(op, kind, key);
        return;
      }
      case 'g':
        this.pending = null;
        if (key !== 'g') {
          this.resetPending();
          return;
        }
        key = 'gg';
        break;
      case null:
        break;
    }

    if (this.op) {
      if (key !== 'gg' && isCountDigit(key, this.opCount)) {
        this.opCount += key;
        return;
      }
      const n = num(this.count) * num(this.opCount);
      const op = this.op;
      if (key === op) {
        this.resetPending();
        this.runOpLine(op, n);
        return;
      }
      if (isTextObjectKind(key) || isFindKind(key) || key === 'g') {
        this.pending = key;
        return;
      }
      this.resetPending();
      if (key === ';' || key === ',') this.runOpFind(op, n, key === ';' ? 'repeat' : 'reverse');
      else this.runOpMotion(op, key, n);
      return;
    }

    if (key !== 'gg' && isCountDigit(key, this.count)) {
      this.count += key;
      return;
    }
    if (key === 'g' || key === 'r' || isFindKind(key)) {
      this.pending = key;
      return;
    }
    if (isOperator(key)) {
      this.op = key;
      return;
    }
    const n = num(this.count);
    this.resetPending();
    const motion = this.motions[key];
    if (motion) {
      motion.run(n, false, 'move');
      return;
    }
    this.commands[key]?.(n);
  }

  private exitVisual(): void {
    if (this.mode === 'visual' && this.vdir > 0) {
      this.k.right(); // collapse to the end...
      this.k.left(); // ...and sit on the last selected char
    } else {
      this.k.left();
    }
    this.setMode('normal');
  }

  private rebuildVline(next: number): void {
    // Collapse back to the start of the anchor paragraph.
    if (this.vline >= 0) {
      this.k.left();
    } else {
      this.k.right();
      this.k.paraUp();
    }
    if (next >= 0) {
      times(next + 1, () => { this.lineFwd(true); });
    } else {
      this.lineFwd(false);
      times(-next + 1, () => { this.k.paraUp(true); });
    }
    this.vline = next;
  }

  private visualOp(key: string): void {
    const linewise = this.mode === 'vline';
    switch (key) {
      case 'd':
      case 'x':
      case 'D':
      case 'X':
        this.applyOp('d', linewise);
        this.setMode('normal');
        return;
      case 'y':
      case 'Y':
        this.applyOp('y', linewise);
        this.setMode('normal');
        return;
      case 'c':
      case 's':
      case 'C':
      case 'S':
        this.applyOp('c', linewise);
        this.lastChange = null;
        this.setMode('insert');
        return;
      case '>':
      case '<':
        this.applyOp(key, linewise);
        this.setMode('normal');
        return;
      case 'p':
      case 'P':
        this.clip.paste();
        this.setMode('normal');
        return;
      case 'r':
        this.pending = 'r';
        return;
      case 'u':
        this.k.undo();
        return;
    }
  }

  private feedVisual(input: string): void {
    let key = input;
    if (ESCAPES.includes(key)) {
      this.exitVisual();
      return;
    }
    switch (this.pending) {
      case 'r':
        this.pending = null;
        if (key.length === 1) {
          this.clip.insertText(key); // replaces the whole selection with one char
          this.setMode('normal');
        }
        return;
      case 'i':
      case 'a': {
        const kind = this.pending;
        this.pending = null;
        this.k.left(); // replace the selection with the object
        this.selectTextObject(kind, key);
        return;
      }
      case 'f':
      case 'F':
      case 't':
      case 'T': {
        const kind = this.pending;
        this.pending = null;
        const n = num(this.count);
        this.count = '';
        if (key.length === 1 && this.findChar({ kind, ch: key }, n, true, 'visual') !== null) {
          this.vdir = kind === 'f' || kind === 't' ? 1 : -1;
        }
        return;
      }
      case 'g':
        this.pending = null;
        if (key !== 'g') return;
        key = 'gg';
        break;
      case null:
        break;
    }
    if (key !== 'gg' && isCountDigit(key, this.count)) {
      this.count += key;
      return;
    }
    const n = num(this.count);
    this.count = '';

    if (key === 'g') {
      this.pending = 'g';
      return;
    }
    if (key === 'v' || key === 'V') {
      const target: Mode = key === 'v' ? 'visual' : 'vline';
      if (this.mode === target) {
        this.exitVisual();
        return;
      }
      this.k.left();
      if (target === 'visual') this.enterVisual();
      else this.enterVline();
      return;
    }

    if (this.mode === 'vline') {
      if (key === 'j' || key === 'k') {
        this.rebuildVline(this.vline + (key === 'j' ? n : -n));
        return;
      }
      if (key === 'G' || key === 'gg') {
        this.k.left();
        if (key === 'G') {
          this.k.docEnd(true);
        } else {
          this.lineFwd(false);
          this.k.docStart(true);
        }
        return;
      }
    } else {
      if (isTextObjectKind(key) || isFindKind(key)) {
        this.pending = key;
        if (isFindKind(key) && n > 1) this.count = String(n); // keep the count for the char
        return;
      }
      const motion = this.motions[key];
      if (motion) {
        this.vdir = motion.dir;
        motion.run(n, true, 'visual');
        return;
      }
    }
    this.visualOp(key);
  }
}
