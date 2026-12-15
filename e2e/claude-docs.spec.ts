// Claude Docs, through the real extension: a Tiptap editor (what Claude Docs
// is built on) in a sandboxed about:srcdoc frame, inside a
// claudeusercontent.com frame, inside a claude.ai page, as on the real site.
// Movement uses the browser's own editing rules, which follow the real OS, so
// this runs as whatever machine it's on.
import { expect, test } from './extension';

type Case = readonly [string, string, string];

const check = (name: string, cases: readonly Case[], tag?: string): void => {
  test(name, tag === undefined ? {} : { tag }, async ({ claude }) => {
    for (const [spec, keys, want] of cases) {
      expect(await claude.run(spec, keys), `${JSON.stringify(spec)} + ${keys}`).toBe(want);
    }
  });
};

test.beforeEach(async ({ claude }) => {
  await claude.goto();
});

check('motions', [
  ['ab|c', 'h', 'a|bc'],
  ['|abcd', '3l', 'abc|d'],
  ['a|bc\ndef', 'j', 'abc\nd|ef'],
  ['abc\nd|ef', 'k', 'a|bc\ndef'],
  ['abc d|ef', '0', '|abc def'],
  ['|abc def', '$', 'abc de|f'],
  ['abc\nd|ef', 'gg', '|abc\ndef'],
  ['|foo bar baz', 'w', 'foo |bar baz'],
  ['foo ba|r', 'b', 'foo |bar'],
  ['|foo bar', 'e', 'fo|o bar'],
  ['|hello world', 'fo;', 'hello w|orld'],
  ['|hello world', 'tw', 'hello| world'],
]);

check('operators and text objects', [
  ['a|bcd', 'x', 'a|cd'],
  ['|foo bar', 'dw', '|bar'],
  ['|hello world', 'dtw', '|world'],
  ['foo b|ar baz', 'diw', 'foo | baz'],
  ['say "he|llo" ok', 'ci"yo<Esc>', 'say "y|o" ok'],
  ['abc\nd|ef\nghi', 'dd', 'abc\n|ghi'],
  ['a|bc\ndef', 'J', 'abc |def'],
]);

check('insert commands', [
  ['a|bc', 'ix<Esc>', 'a|xbc'],
  ['|abc', 'Ax<Esc>', 'abc|x'],
  ['a|bc\ndef', 'ox<Esc>', 'abc\n|x\ndef'],
]);

check('linewise yank and put (pasted as new paragraphs)', [
  ['a|bc\ndef', 'yyp', 'abc\n|abc\ndef'],
  ['|one\ntwo\nthree', 'ddp', 'two\n|one\nthree'],
  ['one\nt|wo\nthree', 'yyP', 'one\n|two\ntwo\nthree'],
]);

check('undo and redo through the editor keymap', [
  ['a|bcd', 'xu', 'a[b]cd'], // the restored text comes back selected: see the bug below
  ['a|bc', 'xu<C-r>', 'a|c'],
]);

// Expected to fail until fixed; Playwright reports it if it starts passing.
test.fail('BUG: undo leaves the restored text selected in normal mode', async ({ claude }) => {
  expect(await claude.run('a|bc', 'xu')).toBe('a|bc');
});

// Line commands are built on paragraph jumps, which differ by platform
// (platform.ts defaultBehavior) and don't depend on native word rules, so the
// claude-docs-win project also runs these, with a Windows user agent.
check(
  'line commands on paragraph jumps',
  [
    ['abc\nd|ef\nghi', 'dd', 'abc\n|ghi'],
    ['a|bc\ndef', 'ox<Esc>', 'abc\n|x\ndef'],
    ['a|bc\ndef', 'Ox<Esc>', '|x\nabc\ndef'],
    ['a|bc\ndef', 'yyp', 'abc\n|abc\ndef'],
    ['|one\ntwo\nthree', 'ddp', 'two\n|one\nthree'],
    ['a\n|b\nc\nd', 'Vjd', 'a\n|d'],
    ['a\nb\n|c\nd', 'Vkd', 'a\n|d'],
  ],
  '@any-os',
);

test.fail('BUG: dd on the last line leaves an empty line behind', { tag: '@any-os' }, async ({ claude }) => {
  expect(await claude.run('abc\ndef\ng|hi', 'dd')).toBe('abc\n|def');
});

check('visual modes', [
  ['|abcd', 'vlld', '|d'],
  ['a\n|b\nc\nd', 'Vjd', 'a\n|d'],
]);

test('the badge shows in the editor frame', async ({ claude }) => {
  await claude.load('|abc');
  await claude.type('i');
  await expect(claude.badge).toHaveText('INSERT');
  await claude.type('<Esc>');
  await expect(claude.badge).toHaveText('NORMAL');
});

test('a text box in a form inside the frame is left alone', async ({ claude }) => {
  const box = claude.page.frameLocator('#frame').frameLocator('#doc').locator('#comment-box');
  await box.focus();
  await claude.type('jjx');
  await expect(box).toHaveText('jjx');
});

test('the claude.ai page around the editor is left alone', async ({ claude }) => {
  const chat = claude.page.locator('#chat');
  await chat.focus();
  await claude.type('jjx');
  await expect(chat).toHaveValue('jjx');
});
