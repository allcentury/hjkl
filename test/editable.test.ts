// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { fragmentText } from '../src/editable';

const html = (s: string): Node => {
  const t = document.createElement('template');
  t.innerHTML = s;
  return t.content;
};

test('one newline between paragraphs', () => {
  expect(fragmentText(html('<p>one</p><p>two</p>'))).toBe('one\ntwo');
});

test('text within a paragraph has no newlines', () => {
  expect(fragmentText(html('quick <strong>brown</strong> fox'))).toBe('quick brown fox');
});

test('empty paragraphs (ProseMirror trailing break) count as one line', () => {
  expect(fragmentText(html('<p>a</p><p><br class="ProseMirror-trailingBreak"></p><p>b</p>'))).toBe('a\n\nb');
});

test('a selection ending at the start of the next paragraph ends in a newline', () => {
  expect(fragmentText(html('<p>line</p><p></p>'))).toBe('line\n');
});

test('list items are lines; nested paragraphs are not doubled', () => {
  expect(fragmentText(html('<p>x</p><ul><li><p>apple</p></li><li><p>banana</p></li></ul>'))).toBe('x\napple\nbanana');
});

test('hard breaks are newlines; non-editable widgets are skipped', () => {
  expect(fragmentText(html('<p>a<br>b<button contenteditable="false">Copy</button></p>'))).toBe('a\nb');
});
