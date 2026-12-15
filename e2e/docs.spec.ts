// Google Docs, through the real extension: real keystrokes in, Docs shortcuts
// and synthetic copy/paste events out, checked against the fixture document.
// Runs twice: as a Mac (docs-mac) and as Windows (docs-win). The fixture only
// answers the shortcuts Docs uses on that platform, so sending Mac shortcuts
// to "Windows" (or a wrong keyCode) fails the test.
//
// The engine's every rule is unit-tested (test/commands.test.ts); these check
// that each kind of command survives the trip through a real browser.
import { expect, test } from './extension';

// [document with |caret, keys, expected document]
type Case = readonly [string, string, string];

const check = (name: string, cases: readonly Case[]): void => {
  test(name, async ({ docs }) => {
    for (const [spec, keys, want] of cases) {
      expect(await docs.run(spec, keys), `${JSON.stringify(spec)} + ${keys}`).toBe(want);
    }
  });
};

test.beforeEach(async ({ docs }) => {
  await docs.goto();
});

test('the page answers to the platform under test', async ({ docs, platform }) => {
  expect((await docs.log()).platform).toBe(platform);
});

check('character and line motions', [
  ['ab|c', 'h', 'a|bc'],
  ['|abcd', '3l', 'abc|d'],
  ['a|bc\ndef', 'j', 'abc\nd|ef'],
  ['abc\nd|ef', 'k', 'a|bc\ndef'],
  ['abc d|ef', '0', '|abc def'],
  ['|abc def', '$', 'abc de|f'],
  ['|abcd', '<ArrowRight><ArrowRight>', 'ab|cd'], // arrows are hjkl in normal mode
]);

check('document and paragraph motions', [
  ['abc\nd|ef', 'gg', '|abc\ndef'],
  ['a|bc\ndef', 'G', 'abc\ndef|'],
  ['a|bc\ndef\nghi', '}', 'abc\n|def\nghi'],
  ['abc\ndef\ngh|i', '{{', 'abc\n|def\nghi'],
  ['a|bc\ndef', '<C-d>', 'abc\ndef|'],
  ['abc\nd|ef', '<C-u>', '|abc\ndef'],
]);

check('word motions read the text through a synthetic copy', [
  ['|foo bar baz', 'w', 'foo |bar baz'],
  ['|foo bar baz', '2w', 'foo bar |baz'],
  ['|foo-bar baz', 'W', 'foo-bar |baz'],
  ['foo ba|r', 'b', 'foo |bar'],
  ['|foo bar', 'e', 'fo|o bar'],
  ['ab|c\ndef', 'w', 'abc\n|def'], // into the next paragraph via Docs' word jump
]);

check('f t ; , and text objects', [
  ['|hello world', 'fo', 'hell|o world'],
  ['|hello world', 'fo;', 'hello w|orld'],
  ['|hello world', 'fo;,', 'hell|o world'],
  ['hello wor|ld', 'Fe', 'h|ello world'],
  ['|hello world', 'tw', 'hello| world'],
  ['|hello world', 'dtw', '|world'],
  ['foo b|ar baz', 'diw', 'foo | baz'],
  ['foo b|ar baz', 'daw', 'foo |baz'],
  ['say "he|llo" ok', 'di"', 'say "|" ok'],
  ['call(a, |b)', 'da(', 'call|'],
]);

check('deleting', [
  ['a|bcd', 'x', 'a|cd'],
  ['ab|cd', 'X', 'a|cd'],
  ['a|bc\ndef', 'D', 'a|\ndef'],
  ['abc\nd|ef\nghi', 'dd', 'abc\n|ghi'],
  ['|a\nb\nc\nd', '2dd', '|c\nd'],
  ['a\n|b\nc\nd', 'dj', 'a\n|d'],
  ['|foo bar', 'dw', '|bar'],
  ['abc d|ef', 'd0', '|ef'],
]);

check('changing and inserting', [
  ['|foo bar', 'cwhi<Esc>', 'h|i bar'],
  ['say "he|llo" ok', 'ci"yo<Esc>', 'say "y|o" ok'],
  ['a|bc', 'ix<Esc>', 'a|xbc'],
  ['a|bc', 'ax<Esc>', 'ab|xc'],
  ['ab|c', 'Ix<Esc>', '|xabc'],
  ['|abc', 'Ax<Esc>', 'abc|x'],
  ['a|bc\ndef', 'ox<Esc>', 'abc\n|x\ndef'],
  ['abc\nd|ef', 'Ox<Esc>', 'abc\n|x\ndef'],
  ['|abc', 'sx<Esc>', '|xbc'],
  ['abc\nd|ef\nghi', 'ccx<Esc>', 'abc\n|x\nghi'],
  ['a|bc def', 'Cx<Esc>', 'a|x'],
  ['a|bc', 'rx', 'a|xc'],
  ['a|bc\ndef', 'J', 'abc |def'],
  ['ab|c', 'i<CR>x<Esc>', 'ab\n|xc'],
  ['ab|c', 'ixy<BS><Esc>', 'ab|xc'],
]);

check('yank and put through the clipboard', [
  ['|ab cd', 'ywP', 'ab |ab cd'],
  ['a|bc\ndef', 'yyp', 'abc\n|abc\ndef'],
  ['|one\ntwo\nthree', 'ddp', 'two\n|one\nthree'],
  ['|a\nb', 'Vyp', 'a\n|a\nb'],
]);

check('undo, redo, repeat and indent', [
  ['a|bc', 'xu', 'a|bc'],
  ['a|bc', 'xu<C-r>', 'a|c'],
  ['|abcd', 'x..', '|d'],
  ['|ab\ncd', 'A!<Esc>j.', 'ab!\ncd|!'],
  ['a|bc\ndef', '>>', '\t|abc\ndef'],
  ['\ta|bc', '<<', '|abc'],
]);

check('visual modes', [
  ['|abcd', 'vlld', '|d'],
  ['|abcd', 'vll<Esc>', 'ab|cd'],
  ['foo b|ar', 'viwd', 'foo |'],
  ['a\n|b\nc\nd', 'Vjd', 'a\n|d'],
  ['a\nb\n|c\nd', 'Vkd', 'a\n|d'],
  ['|a\nb\nc', 'Vj>', '\t|a\n\tb\nc'],
]);

test('/ ? n N open and drive the find bar', async ({ docs }) => {
  await docs.run('|abc', '/');
  await docs.type('?n2N');
  expect((await docs.log()).events).toEqual(['find', 'find', 'findNext', 'findPrev', 'findPrev']);
});

test('the badge shows the mode and pending keys', async ({ docs }) => {
  await docs.load('|abc\ndef');
  await docs.type('2d');
  await expect(docs.badge).toHaveText('NORMAL  2d');
  await docs.type('<Esc>i');
  await expect(docs.badge).toHaveText('INSERT');
  await docs.type('<Esc>v');
  await expect(docs.badge).toHaveText('VISUAL');
  await docs.type('V');
  await expect(docs.badge).toHaveText('V-LINE');
  await docs.type('<Esc>');
  await expect(docs.badge).toHaveText('NORMAL');
  await expect(docs.page.locator('html')).toHaveAttribute('data-nvim-mode', 'normal');
});

test('insert mode lets keys through to Docs', async ({ docs }) => {
  await docs.load('a|bc');
  await docs.type('ixy');
  expect((await docs.log()).typed).toEqual(['x', 'y']);
  await docs.type('<Esc>');
  expect((await docs.log()).typed).toEqual(['x', 'y']); // Escape is vim's, not Docs'
  expect(await docs.show()).toBe('ax|ybc');
});

test('editor shortcuts and Shift+arrows pass through in normal mode', async ({ docs, platform }) => {
  await docs.load('|abc');
  const bold = platform === 'mac' ? 'Meta+b' : 'Control+b';
  await docs.page.keyboard.press(bold);
  await docs.page.keyboard.press('Shift+ArrowRight');
  const { typed } = await docs.log();
  expect(typed).toEqual([bold, 'Shift+ArrowRight']);
  expect(await docs.show()).toBe('[a]bc');
});

test('clicking the badge turns vim off and on', async ({ docs }) => {
  await docs.load('|abc');
  await docs.badge.click();
  await expect(docs.badge).toHaveText('VIM OFF');
  await docs.type('x'); // with vim off, x is typed
  expect(await docs.show()).toBe('x|abc');
  await docs.badge.click();
  await expect(docs.badge).toHaveText('NORMAL');
  await docs.type('x'); // and now it deletes
  expect(await docs.show()).toBe('x|bc');
});
