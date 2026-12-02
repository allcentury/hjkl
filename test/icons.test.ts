import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { logoSvg } from '../scripts/icons';

describe('logo assets', () => {
  // assets/ is committed for the README and store listing; scripts/icons.ts is
  // the source of truth. Regenerate with `npm run assets`.
  it.each([
    ['assets/logo.svg', 'active'],
    ['assets/logo-inactive.svg', 'inactive'],
  ] as const)('%s matches scripts/icons.ts', (path, variant) => {
    expect(readFileSync(path, 'utf8')).toBe(logoSvg(variant));
  });
});
