import { afterEach, expect, test, vi } from 'vitest';
import { defaultBehavior, detectMac } from '../src/platform';

afterEach(() => {
  vi.unstubAllGlobals();
});

const as = (nav: object): void => {
  vi.stubGlobal('navigator', nav);
};

test('detects a Mac from client hints, or from the user agent without them', () => {
  as({ userAgentData: { platform: 'macOS' }, userAgent: 'x' });
  expect(detectMac()).toBe(true);
  as({ userAgentData: { platform: 'Windows' }, userAgent: 'Macintosh' });
  expect(detectMac()).toBe(false);
  as({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' });
  expect(detectMac()).toBe(true);
  as({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' });
  expect(detectMac()).toBe(false);
});

test('word and paragraph jumps follow the platform', () => {
  expect(defaultBehavior(true, 'insert')).toEqual({ wordStyle: 'end', paraStyle: 'end', linePaste: 'insert' });
  expect(defaultBehavior(false, 'split')).toEqual({ wordStyle: 'start', paraStyle: 'start', linePaste: 'split' });
});
