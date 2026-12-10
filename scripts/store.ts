/// <reference types="node" />
// Renders the Chrome Web Store listing images into store/listing/ with
// headless Chrome:
//   screenshot-*.png  1280x800  store/src/screenshot.html around store/final/*.png
//   promo-440x280.png           store/src/promo.html
//   marquee-1400x560.png        store/src/marquee.html
// Captures come from the dev build (see src/dev/capture.ts); captions live in
// store/src/screenshot.html. Set CHROME to use another Chrome binary.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = process.env['CHROME'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = 'store/listing';
const SCREENSHOTS = ['docs-visual-line', 'docs-change-inside-quotes', 'claude-operator-pending'] as const;

const profile = mkdtempSync(join(tmpdir(), 'hjkl-store-'));

function render(page: string, hash: string, size: readonly [number, number], out: string): void {
  const url = pathToFileURL(resolve('store/src', page)).href + (hash ? `#${hash}` : '');
  execFileSync(
    CHROME,
    [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--allow-file-access-from-files',
      `--user-data-dir=${profile}`,
      '--virtual-time-budget=5000', // let the web fonts load
      `--window-size=${String(size[0])},${String(size[1])}`,
      `--screenshot=${resolve(out)}`,
      url,
    ],
    { stdio: 'ignore' },
  );
  console.log(`[store] ${out}`);
}

try {
  mkdirSync(OUT, { recursive: true });
  SCREENSHOTS.forEach((name, i) => {
    render('screenshot.html', name, [1280, 800], `${OUT}/screenshot-${String(i + 1)}-${name}.png`);
  });
  render('promo.html', '', [440, 280], `${OUT}/promo-440x280.png`);
  render('marquee.html', '', [1400, 560], `${OUT}/marquee-1400x560.png`);
} finally {
  rmSync(profile, { recursive: true, force: true });
}
