import { expect, test } from 'vitest';
import { normalizeKey, type KeyLike } from '../src/input';

const key = (k: string, mods: Partial<Omit<KeyLike, 'key'>> = {}): KeyLike => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

test('normal mode swallows printable keys and maps arrows to hjkl', () => {
  expect(normalizeKey(key('x'), 'normal')).toEqual({ kind: 'feed', key: 'x' });
  expect(normalizeKey(key('ArrowDown'), 'normal')).toEqual({ kind: 'feed', key: 'j' });
  expect(normalizeKey(key('ArrowDown', { shiftKey: true }), 'normal')).toEqual({ kind: 'pass' });
});

test('Cmd shortcuts and unhandled Ctrl combos pass through', () => {
  expect(normalizeKey(key('b', { metaKey: true }), 'normal')).toEqual({ kind: 'pass' });
  expect(normalizeKey(key('c', { ctrlKey: true }), 'normal')).toEqual({ kind: 'pass' });
  expect(normalizeKey(key('r', { ctrlKey: true }), 'visual')).toEqual({ kind: 'feed', key: 'C-r' });
});

test('insert mode records typing and leaves on Escape or Ctrl-[', () => {
  expect(normalizeKey(key('a'), 'insert')).toEqual({ kind: 'record', key: 'a' });
  expect(normalizeKey(key('Escape'), 'insert')).toEqual({ kind: 'exit-insert' });
  expect(normalizeKey(key('[', { ctrlKey: true }), 'insert')).toEqual({ kind: 'exit-insert' });
  expect(normalizeKey(key('z', { metaKey: true }), 'insert')).toEqual({ kind: 'pass' });
});

test('bare modifier keydowns are ignored', () => {
  expect(normalizeKey(key('Shift', { shiftKey: true }), 'normal')).toEqual({ kind: 'pass' });
});
