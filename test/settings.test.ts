import { expect, test } from 'vitest';
import { allSites, BUILT_IN_SITES, isValidMatchPattern, originOf, toMatchPattern } from '../src/settings';

test('turns what people type into match patterns', () => {
  expect(toMatchPattern('claude.ai')).toBe('https://claude.ai/*');
  expect(toMatchPattern('  https://cursor.com/agents ')).toBe('https://cursor.com/agents');
  expect(toMatchPattern('https://cursor.com/agents/')).toBe('https://cursor.com/agents/*');
  expect(toMatchPattern('*.example.com/docs/*')).toBe('https://*.example.com/docs/*');
  expect(toMatchPattern('http://localhost:3000')).toBe('http://localhost:3000/*');
  expect(toMatchPattern('*://*/*')).toBe('*://*/*');
  expect(toMatchPattern('')).toBeNull();
  expect(toMatchPattern('ftp://x.com')).toBeNull();
  expect(toMatchPattern('https://exa*mple.com/')).toBeNull();
});

test('validates match patterns', () => {
  expect(isValidMatchPattern('https://docs.google.com/document/*')).toBe(true);
  expect(isValidMatchPattern('*://*/*')).toBe(true);
  expect(isValidMatchPattern('https://docs.google.com')).toBe(false); // needs a path
});

test('originOf gives the permission Chrome grants', () => {
  expect(originOf('https://docs.google.com/document/*')).toBe('https://docs.google.com/*');
  expect(originOf('*://*.example.com/a/b')).toBe('*://*.example.com/*');
});

test('allSites puts built-ins first and drops duplicates', () => {
  expect(allSites({ sites: ['https://example.com/*', BUILT_IN_SITES[0] ?? ''] })).toEqual([
    ...BUILT_IN_SITES,
    'https://example.com/*',
  ]);
});
