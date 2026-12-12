// What the fixture pages expose to the tests (via page.evaluate).

export interface DocsFixture {
  /** 'mac' or 'win': which shortcuts the page answers to, from its user agent. */
  readonly platform: 'mac' | 'win';
  /** Replace the document. `spec` marks the caret with "|". */
  load(spec: string): void;
  /** The document with "|" at the caret or [ ] around the selection. */
  show(): string;
  /** Real (trusted) keystrokes that reached the editor, i.e. that vim let through. */
  readonly typed: string[];
  /** Real keystrokes that reached the editor outside insert mode ("normal: x"): vim should have taken them. */
  readonly leaked: string[];
  /** Synthetic shortcuts the page did not recognise for its platform. */
  readonly unknown: string[];
  /** Find-bar calls (find, findNext, findPrev), in order. */
  readonly events: readonly string[];
}

export interface EditorFixture {
  load(spec: string): void;
  show(): string;
  /** Focused, and past the moment after focus when ProseMirror second-guesses the caret. */
  settled(): boolean;
}

declare global {
  interface Window {
    __docs?: DocsFixture;
    __editor?: EditorFixture;
  }
}
