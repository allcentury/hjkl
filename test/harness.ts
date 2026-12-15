// Runs the vim engine against FakeDocs: "text with |caret" + keys -> result.
// In results, "|" is the caret (the normal-mode cursor is the char after it)
// and [ ] marks a selection.
import { test } from 'vitest';
import { VimEngine } from '../src/engine';
import type { DisplayMode, EditorBehavior, StatusView, TextReader } from '../src/types';
import { FakeDocs } from './fake-docs';

export const MAC: EditorBehavior = { wordStyle: 'end', paraStyle: 'end', linePaste: 'insert' };
export const WIN: EditorBehavior = { wordStyle: 'start', paraStyle: 'start', linePaste: 'insert' };

const NAMED: Readonly<Record<string, string>> = { Esc: 'Escape', CR: 'Enter', BS: 'Backspace' };

/** Split "d2w<Esc><C-r>" into ['d', '2', 'w', 'Escape', 'C-r']. */
export function tokens(keys: string): string[] {
  return (keys.match(/<[^>]+>|./gu) ?? []).map((k) => {
    if (k.length === 1) return k;
    const name = k.slice(1, -1);
    return NAMED[name] ?? name; // <C-r> -> C-r
  });
}

export interface RunOptions {
  /** Pretend the editor won't share its text, to exercise the fallbacks. */
  readonly noText?: boolean;
}

export interface Session {
  readonly doc: FakeDocs;
  readonly engine: VimEngine;
  /** What the status badge last showed: mode, and pending keys if any. */
  readonly status: () => string;
  /** Type more keys. */
  readonly type: (keys: string) => void;
}

export function session(spec: string, behavior: EditorBehavior = MAC, opts: RunOptions = {}): Session {
  const doc = new FakeDocs(spec, behavior);
  let shown = '';
  const view: StatusView = {
    render: (mode: DisplayMode, pending: string) => {
      shown = pending === '' ? mode : `${mode} ${pending}`;
    },
  };
  const text: TextReader = opts.noText === true ? { selection: () => null } : doc;
  const engine = new VimEngine({ keys: doc, clip: doc, text, behavior, view });
  const type = (keys: string): void => {
    for (const k of tokens(keys)) {
      if (engine.mode !== 'insert') {
        engine.feed(k);
        continue;
      }
      // What Docs does with a real keystroke in insert mode, which the
      // extension lets through and records for '.'.
      if (k === 'Escape') {
        engine.exitInsert();
        continue;
      }
      if (k === 'Enter') doc.enter();
      else if (k === 'Backspace') doc.backspace();
      else doc.insertText(k);
      engine.recordInsertKey(k);
    }
  };
  return { doc, engine, status: () => shown, type };
}

export function run(spec: string, keys: string, behavior: EditorBehavior = MAC, opts: RunOptions = {}): string {
  const s = session(spec, behavior, opts);
  s.type(keys);
  return s.doc.show();
}

/** Each behavior runs on both Mac-style and Windows-style Docs key handling. */
export const both = (name: string, fn: (b: EditorBehavior) => void): void => {
  test(`${name} (mac)`, () => {
    fn(MAC);
  });
  test(`${name} (win)`, () => {
    fn(WIN);
  });
};

/**
 * A known bug, written as the correct expectation. The test passes while the
 * bug is there; when someone fixes it, the test fails, so flip it to `both`.
 */
export const bug = (name: string, fn: (b: EditorBehavior) => void, platforms: readonly ('mac' | 'win')[] = ['mac', 'win']): void => {
  for (const p of platforms) {
    test.fails(`BUG: ${name} (${p})`, () => {
      fn(p === 'mac' ? MAC : WIN);
    });
  }
};
