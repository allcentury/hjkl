// End-to-end behavior against a simulated document: "text with |caret" + keys
// -> resulting text. In results, "|" is the caret (the normal-mode cursor is
// the char after it) and [ ] marks a selection.
import { describe, expect, test } from 'vitest';
import { VimEngine } from '../src/engine';
import type { EditorBehavior } from '../src/types';
import { FakeDocs } from './fake-docs';

const MAC: EditorBehavior = { wordStyle: 'end', paraStyle: 'end', linePaste: 'insert' };
const WIN: EditorBehavior = { wordStyle: 'start', paraStyle: 'start', linePaste: 'insert' };

/** Split "dtw<Esc>" into ['d', 't', 'w', 'Escape']. */
function tokens(keys: string): string[] {
  return keys.match(/<Esc>|./gu)?.map((k) => (k === '<Esc>' ? 'Escape' : k)) ?? [];
}

function run(spec: string, keys: string, behavior: EditorBehavior = MAC): string {
  const doc = new FakeDocs(spec, behavior);
  const engine = new VimEngine({ keys: doc, clip: doc, text: doc, behavior });
  for (const k of tokens(keys)) {
    if (engine.mode === 'insert') {
      if (k === 'Escape') engine.exitInsert();
      else {
        doc.insertText(k); // what Docs does with a real keystroke
        engine.recordInsertKey(k);
      }
    } else {
      engine.feed(k);
    }
  }
  return doc.show();
}

// Each behavior runs on both Mac-style and Windows-style Docs key handling.
const both = (name: string, fn: (b: EditorBehavior) => void): void => {
  test(`${name} (mac)`, () => { fn(MAC); });
  test(`${name} (win)`, () => { fn(WIN); });
};

describe('f / F / t / T', () => {
  both('dtw deletes up to the w', (b) => {
    expect(run(' |hello world', 'dtw', b)).toBe(' |world');
  });
  both('dfw, fw, tw', (b) => {
    expect(run('|hello world', 'dfw', b)).toBe('|orld');
    expect(run('|hello world', 'fw', b)).toBe('hello |world');
    expect(run('|hello world', 'tw', b)).toBe('hello| world');
  });
  both('F and T search backwards', (b) => {
    expect(run('hello wor|ld', 'Fo', b)).toBe('hello w|orld');
    expect(run('hello wor|ld', 'dFh', b)).toBe('|ld');
    expect(run('hello wor|ld', 'dTh', b)).toBe('h|ld');
  });
  both('counts, ; and ,', (b) => {
    expect(run('|a.b.c.d', '2f.', b)).toBe('a.b|.c.d');
    expect(run('|a.b.c.d', 'f.;;', b)).toBe('a.b.c|.d');
    expect(run('|a.b.c.d', 'f.;,', b)).toBe('a|.b.c.d');
    expect(run('|a.b.c.d', 'd2t.', b)).toBe('|.c.d');
  });
  both('a missing char or an adjacent t-target deletes nothing', (b) => {
    expect(run('a|wx', 'dtz', b)).toBe('a|wx');
    expect(run('a|wx', 'dtx', b)).toBe('a|x'); // deletes just "w"
    expect(run('a|wx', 'dtw', b)).toBe('a|wx'); // target is under the cursor: nothing to delete
  });
  both('stays within the paragraph', (b) => {
    expect(run('|abc\nxyz', 'dtx', b)).toBe('|abc\nxyz');
  });
  both('. repeats dt', (b) => {
    expect(run('|a,b,c', 'dt,x.', b)).toBe('|,c');
  });
  both('visual f extends the selection forward', (b) => {
    expect(run('|hello world', 'vfwd', b)).toBe('|orld');
  });
});

describe('word motions read the text', () => {
  both('w from a word, from whitespace, and with punctuation', (b) => {
    expect(run('|foo bar baz', 'w', b)).toBe('foo |bar baz');
    expect(run('foo| bar', 'w', b)).toBe('foo |bar'); // previously skipped a word on Mac
    expect(run('|foo-bar baz', 'w', b)).toBe('foo|-bar baz');
    expect(run('|foo-bar baz', 'W', b)).toBe('foo-bar |baz');
    expect(run('|a b c d', '3w', b)).toBe('a b c |d');
  });
  both('e and b', (b) => {
    expect(run('|foo bar', 'e', b)).toBe('fo|o bar');
    expect(run('|foo bar', 'ee', b)).toBe('foo ba|r');
    expect(run('foo ba|r', 'b', b)).toBe('foo |bar');
    expect(run('foo ba|r', 'bb', b)).toBe('|foo bar');
    expect(run('foo.bar ba|z', 'B', b)).toBe('foo.bar |baz');
  });
  both('dw, de, db, cw', (b) => {
    expect(run('|foo bar', 'dw', b)).toBe('|bar');
    expect(run('foo |bar\nnext', 'dw', b)).toBe('foo |\nnext'); // last word: stop at end of line
    expect(run('|foo bar', 'de', b)).toBe('| bar');
    expect(run('foo |bar', 'db', b)).toBe('|bar');
    expect(run('|foo bar', 'cwhi<Esc>', b)).toBe('h|i bar');
  });
});

describe('text objects', () => {
  both('iw and aw', (b) => {
    expect(run('foo b|ar baz', 'diw', b)).toBe('foo | baz');
    expect(run('foo b|ar baz', 'daw', b)).toBe('foo |baz');
    expect(run('foo b|ar', 'daw', b)).toBe('foo|'); // no trailing space: takes the leading one
    expect(run('foo| \tbar', 'diw', b)).toBe('foo|bar');
  });
  both('quotes, including Docs smart quotes', (b) => {
    expect(run('say "he|llo there" ok', 'di"', b)).toBe('say "|" ok');
    expect(run('say "he|llo there" ok', 'da"', b)).toBe('say |ok');
    expect(run('say “he|llo” ok', 'ci"yo<Esc>', b)).toBe('say “y|o” ok');
    expect(run("it's '|x'", "di'", b)).toBe("it's '|x'"); // the apostrophe pairs first, like vim: no match
    expect(run('|say "hi" ok', 'di"', b)).toBe('say "|" ok'); // searches forward in the line
  });
  both('brackets', (b) => {
    expect(run('call(a, (|b), c)', 'di(', b)).toBe('call(a, (|), c)');
    expect(run('call(a, (|b), c)', 'da(', b)).toBe('call(a, |, c)');
    expect(run('call(a|, (b), c)', 'dib', b)).toBe('call(|)');
    expect(run('x = [1, |2]', 'ci]9<Esc>', b)).toBe('x = [|9]');
    expect(run('f(|) {}', 'di{', b)).toBe('f(|) {}'); // not inside braces: nothing happens
  });
  both('empty objects: d does nothing, c just enters insert', (b) => {
    expect(run('a "|" b', 'di"', b)).toBe('a "|" b');
    expect(run('a (|) b', 'ci(x<Esc>', b)).toBe('a (|x) b');
  });
  both('not found: c stays in normal mode', (b) => {
    // The x runs as a normal-mode command (deleting "p"), so ci( didn't enter insert mode.
    expect(run('|plain text', 'ci(x', b)).toBe('|lain text');
  });
  both('visual i" / a( select the object', (b) => {
    expect(run('say "a|bc" x', 'vi"', b)).toBe('say "[abc]" x');
    expect(run('say "a|bc" x', 'vi"d', b)).toBe('say "|" x');
    expect(run('f(a, |b)', 'va(y', b)).toBe('f|(a, b)');
  });
  both('. repeats ci"', (b) => {
    expect(run('|"a" "b"', 'ci"x<Esc>W.', b)).toBe('"x" "|x"');
  });
});

describe("linePaste 'split' (rich-text editors like ProseMirror)", () => {
  const SPLIT_MAC: EditorBehavior = { ...MAC, linePaste: 'split' };
  const SPLIT_WIN: EditorBehavior = { ...WIN, linePaste: 'split' };
  for (const [name, b] of [['mac', SPLIT_MAC], ['win', SPLIT_WIN]] as const) {
    test(`ddp swaps lines (${name})`, () => {
      expect(run('|one\ntwo\nthree', 'ddp', b)).toBe('two\n|one\nthree');
    });
    test(`yyP copies the line above (${name})`, () => {
      expect(run('one\nt|wo\nthree', 'yyP', b)).toBe('one\n|two\ntwo\nthree');
    });
    test(`yy2p pastes twice (${name})`, () => {
      expect(run('|one\ntwo', 'yy2p', b)).toBe('one\n|one\none\ntwo');
    });
    test(`matches 'insert' mode for a middle line (${name})`, () => {
      const insert = name === 'mac' ? MAC : WIN;
      expect(run('a\n|b\nc', 'yyp', b)).toBe(run('a\n|b\nc', 'yyp', insert));
    });
  }
});
