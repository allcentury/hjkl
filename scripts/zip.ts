/// <reference types="node" />
// Packages release/ as hjkl-<version>.zip, the file the Chrome Web Store takes.
// npm run zip builds release/ first. It is separate from dist/ so packaging
// never disturbs a running `npm run dev`.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const DIR = 'release';
const manifest = JSON.parse(readFileSync(`${DIR}/manifest.json`, 'utf8')) as { version?: string; permissions?: string[] };
if (manifest.version !== version) {
  throw new Error(`${DIR}/ is version ${String(manifest.version)}, expected ${version}: run npm run zip`);
}
if (manifest.permissions?.includes('tabs')) {
  throw new Error(`${DIR}/ is a dev build (it has the dev-only tabs permission): run npm run zip`);
}

const out = resolve(`hjkl-${version}.zip`);
rmSync(out, { force: true });
execFileSync('zip', ['-qr', out, '.'], { cwd: DIR, stdio: 'inherit' });
console.log(`[zip] ${out}`);
