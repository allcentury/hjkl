export type Mode = 'normal' | 'insert' | 'visual' | 'vline';
export type DisplayMode = Mode | 'off';
export type Operator = 'd' | 'c' | 'y' | '>' | '<';
export type RegisterKind = 'char' | 'line';
export type MotionContext = 'move' | 'op' | 'visual';

/**
 * How an editor moves the caret for word/paragraph jumps. These differ between
 * platforms and editors, so they are data, not code.
 *  - wordStyle 'end':   Word+Right goes to the END of the current word (macOS)
 *  - wordStyle 'start': Word+Right goes to the START of the next word (Windows)
 *  - paraStyle 'end':   Para+Down goes to the END of the current paragraph
 *  - paraStyle 'start': Para+Down goes to the START of the next paragraph
 *  - linePaste 'insert': linewise p pastes the copied lines (newline included)
 *    at the start of the next paragraph (Google Docs keeps their formatting)
 *  - linePaste 'split':  linewise p opens a new paragraph and types the lines'
 *    text into it, for editors that would merge a pasted paragraph into the
 *    block it lands in (ProseMirror merges it into the next list item)
 */
export interface EditorBehavior {
  readonly wordStyle: 'end' | 'start';
  readonly paraStyle: 'end' | 'start';
  readonly linePaste: 'insert' | 'split';
}

/** Keys that can be replayed literally (dot-repeat of insert-mode typing). */
export type ReplayKey = 'Backspace' | 'Enter' | 'Delete' | 'Tab';

/** Caret primitives. `select` extends the selection (Shift held). */
export interface Keys {
  left(select?: boolean): void;
  right(select?: boolean): void;
  up(select?: boolean): void;
  down(select?: boolean): void;
  home(select?: boolean): void;
  end(select?: boolean): void;
  wordL(select?: boolean): void;
  wordR(select?: boolean): void;
  paraUp(select?: boolean): void;
  paraDown(select?: boolean): void;
  docStart(select?: boolean): void;
  docEnd(select?: boolean): void;
  pageUp(select?: boolean): void;
  pageDown(select?: boolean): void;
  backspace(): void;
  del(): void;
  enter(): void;
  undo(): void;
  redo(): void;
  indent(): void;
  outdent(): void;
  find(): void;
  findNext(): void;
  findPrev(): void;
  send(key: ReplayKey): void;
}

/** The system clipboard is the only register. */
export interface Clipboard {
  copy(): void;
  paste(): void;
  /** Insert literal text at the caret, replacing any selection. */
  insertText(text: string): void;
}

/** Reads the currently selected document text, or null when it can't be read. */
export interface TextReader {
  selection(): string | null;
}

export interface StatusView {
  render(mode: DisplayMode, pending: string): void;
}
