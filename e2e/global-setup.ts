/// <reference types="node" />
// Before the interaction tests: a production build of the extension, and the
// fixture pages' scripts, into .e2e/.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { build } from 'esbuild';
import { BUILT_FIXTURES, EXTENSION_DIR, ROOT } from './paths';

export default async function globalSetup(): Promise<void> {
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', 'scripts/build.ts', '--out', EXTENSION_DIR],
    { cwd: ROOT, stdio: 'inherit' },
  );
  await build({
    entryPoints: {
      'docs-page': join(ROOT, 'e2e/fixtures/docs-page.ts'),
      'claude-editor': join(ROOT, 'e2e/fixtures/claude-editor.ts'),
    },
    outdir: BUILT_FIXTURES,
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    logLevel: 'warning',
  });
}
