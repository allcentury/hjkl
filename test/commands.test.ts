// Every command in the README's "Supported" table, against the simulated
// document, on Mac-style and Windows-style key handling. See test/harness.ts
// for the notation. Where hjkl knowingly differs from vim, a comment says so.
import { describe, expect, test } from 'vitest';
import { both, bug, MAC, run, session, WIN } from './harness';

describe('motions', () => {
  both('h l, with counts, space and backspace', (b) => {
    expect(run('ab|c', 'h', b)).toBe('a|bc');
    expect(run('abc|d', '2h', b)).toBe('a|bcd');
    expect(run('|abc', 'l', b)).toBe('a|bc');
    expect(run('|abcd', '3l', b)).toBe('abc|d');
    expect(run('|abc', ' ', b)).toBe('a|bc');
    expect(run('ab|c', '<BS>', b)).toBe('a|bc');
  });
  both('j k keep the column, with counts and Enter', (b) => {
    expect(run('a|bc\ndef', 'j', b)).toBe('abc\nd|ef');
    expect(run('abc\nd|ef', 'k', b)).toBe('a|bc\ndef');
    expect(run('|a\nb\nc', '2j', b)).toBe('a\nb\n|c');
    expect(run('a\nb\n|c', '2k', b)).toBe('|a\nb\nc');
    expect(run('|a\nb', '<CR>', b)).toBe('a\n|b');
  });
  both('0 ^ $', (b) => {
    expect(run('abc d|ef', '0', b)).toBe('|abc def');
    expect(run('abc d|ef', '^', b)).toBe('|abc def'); // vim: first non-blank; hjkl: start of line
    expect(run('|abc def', '$', b)).toBe('abc de|f');
    expect(run('|ab\ncd\nef', '2$', b)).toBe('ab\nc|d\nef');
  });
  both('gg G', (b) => {
    expect(run('abc\nd|ef', 'gg', b)).toBe('|abc\ndef');
    expect(run('a|bc\ndef', 'G', b)).toBe('abc\ndef|'); // vim: start of the last line; hjkl: end of the doc
  });
  both('{ } jump by paragraph', (b) => {
    expect(run('a|bc\ndef\nghi', '}', b)).toBe('abc\n|def\nghi');
    expect(run('a|bc\ndef\nghi', '2}', b)).toBe('abc\ndef\n|ghi');
    expect(run('abc\ndef\ngh|i', '{', b)).toBe('abc\ndef\n|ghi');
    expect(run('abc\ndef\ngh|i', '{{', b)).toBe('abc\n|def\nghi');
  });
  both('Ctrl-d Ctrl-u page down and up', (b) => {
    expect(run('a|bc\ndef', '<C-d>', b)).toBe('abc\ndef|');
    expect(run('abc\nd|ef', '<C-u>', b)).toBe('|abc\ndef');
  });
  both('W B E', (b) => {
    expect(run('|a.b c.d e', 'W', b)).toBe('a.b |c.d e');
    expect(run('|a.b c.d e', '2W', b)).toBe('a.b c.d |e');
    expect(run('a.b c.|d', 'B', b)).toBe('a.b |c.d');
    expect(run('|a.b c.d', 'E', b)).toBe('a.|b c.d');
    expect(run('|a.b c.d', '2E', b)).toBe('a.b c.|d');
  });
  both('w and b cross paragraphs', (b) => {
    expect(run('ab|c\ndef', 'w', b)).toBe('abc\n|def');
    expect(run('abc\n|def', 'b', b)).toBe('|abc\ndef');
  });
});

describe('insert commands', () => {
  both('i a I A', (b) => {
    expect(run('a|bc', 'ix<Esc>', b)).toBe('a|xbc');
    expect(run('a|bc', 'ax<Esc>', b)).toBe('ab|xc');
    expect(run('ab|c', 'Ix<Esc>', b)).toBe('|xabc');
    expect(run('|abc', 'Ax<Esc>', b)).toBe('abc|x');
  });
  both('Escape without typing leaves the caret alone', (b) => {
    expect(run('a|bc', 'i<Esc>', b)).toBe('a|bc');
  });
  both('Enter and Backspace in insert mode', (b) => {
    expect(run('ab|c', 'i<CR>x<Esc>', b)).toBe('ab\n|xc');
    expect(run('ab|c', 'ixy<BS><Esc>', b)).toBe('ab|xc');
  });
  both('o and O open a paragraph', (b) => {
    expect(run('a|bc\ndef', 'ox<Esc>', b)).toBe('abc\n|x\ndef');
    expect(run('abc\nd|ef', 'Ox<Esc>', b)).toBe('abc\n|x\ndef');
    expect(run('a|bc', 'Ox<Esc>', b)).toBe('|x\nabc');
  });
  test('o on the last paragraph (mac)', () => {
    expect(run('a|bc', 'ox<Esc>', MAC)).toBe('abc\n|x');
  });
  bug('o on the last paragraph lands one char short with Windows-style paragraph jumps', (b) => {
    expect(run('a|bc', 'ox<Esc>', b)).toBe('abc\n|x');
  }, ['win']);
  both('s S C', (b) => {
    expect(run('|abc', 'sx<Esc>', b)).toBe('|xbc');
    expect(run('|abc', '2sx<Esc>', b)).toBe('|xc');
    expect(run('abc\nd|ef\nghi', 'Sx<Esc>', b)).toBe('abc\n|x\nghi');
    expect(run('a|bc def', 'Cx<Esc>', b)).toBe('a|x');
  });
  both('cc changes the whole paragraph', (b) => {
    expect(run('abc\nd|ef\nghi', 'ccx<Esc>', b)).toBe('abc\n|x\nghi');
  });
});

describe('deleting and changing', () => {
  both('x X with counts', (b) => {
    expect(run('a|bcd', 'x', b)).toBe('a|cd');
    expect(run('a|bcd', '2x', b)).toBe('a|d');
    expect(run('ab|cd', 'X', b)).toBe('a|cd');
    expect(run('abc|d', '2X', b)).toBe('a|d');
  });
  both('D and d$', (b) => {
    expect(run('a|bc\ndef', 'D', b)).toBe('a|\ndef');
    expect(run('a|bc\ndef', 'd$', b)).toBe('a|\ndef');
  });
  both('dd with counts', (b) => {
    expect(run('abc\nd|ef\nghi', 'dd', b)).toBe('abc\n|ghi');
    expect(run('|a\nb\nc\nd', '2dd', b)).toBe('|c\nd');
    expect(run('|a\nb\nc\nd', 'd2d', b)).toBe('|c\nd');
  });
  bug('dd on the last line deletes it and its line break, not just its text', (b) => {
    expect(run('abc\ndef\ng|hi', 'dd', b)).toBe('abc\n|def');
  });
  both('dj dk dG dgg are linewise', (b) => {
    expect(run('a\n|b\nc\nd', 'dj', b)).toBe('a\n|d');
    expect(run('a\nb\n|c\nd', 'dk', b)).toBe('a\n|d');
    expect(run('a\n|b\nc', 'dgg', b)).toBe('|c');
  });
  both('d with h l 0 e b', (b) => {
    expect(run('ab|cd', 'dh', b)).toBe('a|cd');
    expect(run('a|bcd', 'dl', b)).toBe('a|cd');
    expect(run('abc d|ef', 'd0', b)).toBe('|ef');
    expect(run('|abc def', 'd2e', b)).toBe('|');
    expect(run('abc def |ghi', 'd2b', b)).toBe('|ghi');
  });
  both('c with $ and b', (b) => {
    expect(run('a|bc', 'c$x<Esc>', b)).toBe('a|x');
    expect(run('abc |def', 'cbx<Esc>', b)).toBe('|xdef');
  });
  both('r and counts', (b) => {
    expect(run('a|bc', 'rx', b)).toBe('a|xc');
    expect(run('|abcd', '3rx', b)).toBe('xx|xd');
  });
  both('J joins with a space', (b) => {
    expect(run('a|bc\ndef', 'J', b)).toBe('abc |def'); // vim leaves the cursor on the space
    expect(run('|a\nb\nc', '3J', b)).toBe('a b |c');
  });
});

describe('yank and put', () => {
  // vim leaves the cursor on the last pasted char; hjkl leaves the caret after it.
  both('yw p and yw P (charwise)', (b) => {
    expect(run('|ab cd', 'ywP', b)).toBe('ab |ab cd');
    expect(run('|ab cd', 'ywp', b)).toBe('aab |b cd');
  });
  both('y$ and ye', (b) => {
    expect(run('a|bc', 'y$P', b)).toBe('abc|bc');
    expect(run('|ab cd', 'yeP', b)).toBe('ab|ab cd');
  });
  both('yy p and Y P (linewise)', (b) => {
    expect(run('a|bc\ndef', 'yyp', b)).toBe('abc\n|abc\ndef');
    expect(run('abc\nd|ef\nghi', 'YP', b)).toBe('abc\n|def\ndef\nghi');
    expect(run('|a\nb\nc', '2yyP', b)).toBe('|a\nb\na\nb\nc');
  });
  both('yj then p', (b) => {
    expect(run('|a\nb\nc', 'yjp', b)).toBe('a\n|a\nb\nb\nc');
  });
  bug('yanking the last paragraph, then P, keeps the lines apart', (b) => {
    expect(run('abc\nd|ef', 'YP', b)).toBe('abc\n|def\ndef');
  });
  bug('p below the last paragraph starts a new one', (b) => {
    expect(run('|a\nb\nc', 'yjGp', b)).toBe('a\nb\nc\n|a\nb');
  });
  both('dd then p moves a line down', (b) => {
    expect(run('|one\ntwo\nthree', 'ddp', b)).toBe('two\n|one\nthree');
  });
  both('the register is the clipboard', (b) => {
    const s = session('|abc def', b);
    s.type('yw');
    expect(s.doc.clipboard).toBe('abc ');
    expect(s.engine.register).toBe('char');
    s.type('yy');
    expect(s.doc.clipboard).toBe('abc def');
    expect(s.engine.register).toBe('line');
  });
});

describe('indent', () => {
  both('>> << and counts', (b) => {
    expect(run('a|bc\ndef', '>>', b)).toBe('\t|abc\ndef');
    expect(run('\ta|bc', '<<', b)).toBe('|abc');
    expect(run('|a\nb\nc', '2>>', b)).toBe('\t|a\n\tb\nc');
    expect(run('|a\nb\nc', '>j', b)).toBe('\t|a\n\tb\nc');
  });
});

describe('undo, redo and repeat', () => {
  both('u and Ctrl-r', (b) => {
    expect(run('a|bc', 'xu', b)).toBe('a|bc');
    expect(run('a|bcd', 'xxu', b)).toBe('a|cd');
    expect(run('a|bcd', 'xx2u', b)).toBe('a|bcd');
    expect(run('a|bc', 'xu<C-r>', b)).toBe('a|c');
  });
  both('. repeats x, dd and an insert', (b) => {
    expect(run('|abcd', 'x..', b)).toBe('|d');
    expect(run('|a\nb\nc\nd', 'dd.', b)).toBe('|c\nd');
    expect(run('|ab\ncd', 'A!<Esc>j.', b)).toBe('ab!\ncd|!');
    expect(run('|abcdef', 'x3.', b)).toBe('|ef');
  });
  both('. does not repeat motions', (b) => {
    expect(run('|abcd', 'xl.', b)).toBe('b|d');
  });
  bug('. after a yank repeats the last change, not the yank', (b) => {
    expect(run('|ab\ncd', 'xyy.', b)).toBe('|\ncd');
    expect(run('|abc d', 'xyw.', b)).toBe('|c d');
  });
});

describe('visual mode', () => {
  both('v selects the cursor char and extends with motions', (b) => {
    expect(run('|abcd', 'v', b)).toBe('[a]bcd');
    expect(run('|abcd', 'vll', b)).toBe('[abc]d');
    expect(run('|abc def', 've', b)).toBe('[abc] def');
  });
  bug('vw includes the first char of the next word', (b) => {
    expect(run('|abc def', 'vw', b)).toBe('[abc d]ef');
  });
  both('Escape leaves the cursor on the last selected char', (b) => {
    expect(run('|abcd', 'vll<Esc>', b)).toBe('ab|cd');
    expect(run('|abcd', 'vll<C-[>', b)).toBe('ab|cd');
    expect(run('|abcd', 'vllv', b)).toBe('ab|cd');
  });
  both('d x y c on a selection', (b) => {
    expect(run('|abcd', 'vld', b)).toBe('|cd');
    expect(run('|abcd', 'vlx', b)).toBe('|cd');
    expect(run('|abcd', 'vlyP', b)).toBe('ab|abcd');
    expect(run('|abcd', 'vlcxy<Esc>', b)).toBe('xy|cd'); // see the bug below
  });
  both('v across paragraphs', (b) => {
    expect(run('a|bc\ndef', 'vjd', b)).toBe('a|f');
  });
  both('p replaces the selection', (b) => {
    expect(run('|ab cd', 'yiwwviwp', b)).toBe('ab ab|');
  });
  both('> and < on a selection', (b) => {
    expect(run('|a\nb\nc', 'vj>', b)).toBe('\t|a\n\tb\nc');
  });
  both('u undoes from visual mode', (b) => {
    const s = session('|abc', b);
    s.type('xvu');
    expect(s.doc.text).toBe('abc');
  });
  both('ip selects the paragraph', (b) => {
    expect(run('a\nb|c\nd', 'vipd', b)).toBe('a\n|\nd');
    expect(run('a\nb|c\nd', 'vapd', b)).toBe('a\n|d');
  });
  bug('vh selects the char before the cursor too', (b) => {
    expect(run('ab|cd', 'vhd', b)).toBe('a|d');
  });
  bug('r replaces every selected char, not the whole selection with one', (b) => {
    expect(run('|abcd', 'vlrx', b)).toBe('|xxcd');
  });
});

describe('visual-line mode', () => {
  both('V selects the paragraph; j k grow and shrink it', (b) => {
    expect(run('abc\nd|ef\nghi', 'V', b)).toBe('abc\n[def\n]ghi');
    expect(run('a\n|b\nc\nd', 'Vjd', b)).toBe('a\n|d');
    expect(run('a\n|b\nc\nd', 'V2jd', b)).toBe('a\n|');
    expect(run('a\nb\n|c\nd', 'Vkd', b)).toBe('a\n|d');
    expect(run('a\n|b\nc\nd', 'Vjkd', b)).toBe('a\n|c\nd');
  });
  both('V y p copies lines', (b) => {
    expect(run('|a\nb', 'Vyp', b)).toBe('a\n|a\nb');
  });
  both('V c replaces the lines with one', (b) => {
    const s = session('a\n|b\nc\nd', b);
    s.type('Vjcx<Esc>');
    expect(s.doc.text).toBe('a\nx\nd');
    expect(s.engine.mode).toBe('normal');
  });
  bug('Escape after a visual c steps back onto the last typed char', (b) => {
    expect(run('a\n|b\nc\nd', 'Vjcx<Esc>', b)).toBe('a\n|x\nd');
    expect(run('|abcd', 'vlcxy<Esc>', b)).toBe('x|ycd');
  });
  both('V G and V gg', (b) => {
    expect(run('a\n|b\nc', 'VGd', b)).toBe('a\n|');
    expect(run('a\n|b\nc', 'Vggd', b)).toBe('|c');
  });
  both('v and V switch between each other', (b) => {
    const s = session('a|bc\ndef', b);
    s.type('vV');
    expect(s.engine.mode).toBe('vline');
    expect(s.doc.show()).toBe('[abc\n]def');
    s.type('v');
    expect(s.engine.mode).toBe('visual');
    s.type('V');
    expect(s.engine.mode).toBe('vline');
    s.type('V');
    expect(s.engine.mode).toBe('normal');
  });
});

describe('search', () => {
  both('/ ? n N use the editor find bar', (b) => {
    const s = session('|abc', b);
    s.type('/');
    s.type('?');
    s.type('n');
    s.type('2N');
    expect(s.doc.events).toEqual(['find', 'find', 'findNext', 'findPrev', 'findPrev']);
  });
});

describe('modes and pending keys', () => {
  test('the badge shows the mode and what is pending', () => {
    const s = session('|abc');
    expect(s.engine.mode).toBe('normal');
    s.type('2d3');
    expect(s.status()).toBe('normal 2d3');
    s.type('<Esc>');
    expect(s.status()).toBe('normal');
    s.type('i');
    expect(s.status()).toBe('insert');
    s.type('<Esc>v');
    expect(s.status()).toBe('visual');
    s.type('<Esc>V');
    expect(s.status()).toBe('vline');
  });
  test('toggle turns vim off and back on in normal mode', () => {
    const s = session('|abc');
    s.type('i');
    s.engine.toggle();
    expect(s.engine.enabled).toBe(false);
    expect(s.status()).toBe('off');
    s.engine.toggle();
    expect(s.status()).toBe('normal');
  });
  both('Escape, Ctrl-[ and Ctrl-c cancel a pending command', (b) => {
    expect(run('|abc', 'd<Esc>x', b)).toBe('|bc');
    expect(run('|abc', 'd<C-[>x', b)).toBe('|bc');
    expect(run('|abc', 'd<C-c>x', b)).toBe('|bc');
    expect(run('|abc', 'gxl', b)).toBe('a|bc'); // g + unknown: dropped
  });
  both('unknown keys do nothing', (b) => {
    expect(run('a|bc', 'QZ', b)).toBe('a|bc');
  });
});

describe('empty paragraphs', () => {
  test('dd yy and o on an empty paragraph (win)', () => {
    expect(run('a\n|\nc', 'dd', WIN)).toBe('a\n|c');
    expect(run('a\n|\nc', 'yyp', WIN)).toBe('a\n\n|\nc');
    expect(run('a\n|\nc', 'ox<Esc>', WIN)).toBe('a\n\n|x\nc');
  });
  // On a Mac, Option+Down from the end of a paragraph goes to the end of the
  // NEXT one, and an empty paragraph's start is also its end. So finding the
  // paragraph start lands one paragraph too far. Needs a check in live Docs.
  bug('dd on an empty paragraph deletes that paragraph, not the next', (b) => {
    expect(run('|\nb\nc', 'dd', b)).toBe('|b\nc');
  }, ['mac']);
  bug('V on an empty paragraph selects it', (b) => {
    expect(run('a\n|\nc', 'V', b)).toBe('a\n[\n]c');
  }, ['mac']);
});

describe('the last word', () => {
  bug('w with no next word goes to the end of the word', (b) => {
    expect(run('|one two three', '3w', b)).toBe('one two thre|e');
  });
});

describe('without the document text (fallbacks)', () => {
  const noText = { noText: true } as const;
  both('w b e use the editor word jumps', (b) => {
    expect(run('|foo bar baz', 'w', b, noText)).toBe('foo |bar baz');
    expect(run('foo bar |baz', 'b', b, noText)).toBe('foo |bar baz');
    expect(run('|foo bar', 'dw', b, noText)).toBe('|bar');
  });
  both('iw uses the editor word jumps', (b) => {
    expect(run('foo b|ar baz', 'diw', b, noText)).toBe('foo | baz');
  });
  both('f and quote objects do nothing', (b) => {
    expect(run('|abc', 'fc', b, noText)).toBe('|abc');
    expect(run('a "|b" c', 'di"', b, noText)).toBe('a "|b" c');
  });
});

describe('Mac and Windows agree', () => {
  // The same keys must give the same text whichever way the editor jumps.
  const cases: readonly (readonly [string, string])[] = [
    ['one |two three\nfour five', 'dw'],
    ['one |two three\nfour five', 'cwX<Esc>'],
    ['one two |three\nfour five', 'de'],
    ['one two |three\nfour five', 'yyjp'],
    ['one two |three\nfour five', 'Vjd'],
    ['one two |three\nfour five\nsix', 'ddjp'],
    ['one two thr|ee', 'bb'],
  ];
  for (const [spec, keys] of cases) {
    test(`${JSON.stringify(spec)} ${keys}`, () => {
      expect(run(spec, keys, WIN)).toBe(run(spec, keys, MAC));
    });
  }
});
