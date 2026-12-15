import { expect, test } from 'vitest';
import { isStatusMessage, isToggleMessage } from '../src/messages';

test('status messages carry an active or paused state', () => {
  expect(isStatusMessage({ type: 'nvim:status', state: 'active' })).toBe(true);
  expect(isStatusMessage({ type: 'nvim:status', state: 'paused' })).toBe(true);
  expect(isStatusMessage({ type: 'nvim:status', state: 'inactive' })).toBe(false); // only the worker sets that
  expect(isStatusMessage({ type: 'nvim:status' })).toBe(false);
  expect(isStatusMessage({ type: 'nvim:toggle' })).toBe(false);
});

test('toggle messages', () => {
  expect(isToggleMessage({ type: 'nvim:toggle' })).toBe(true);
  for (const m of [null, undefined, 'nvim:toggle', {}, { type: 'other' }]) expect(isToggleMessage(m)).toBe(false);
});
