/// <reference types="node" />
// Interaction tests: the built extension in Chromium, on fixture pages served
// at the real Google Docs and Claude Docs addresses (see e2e/).
import { defineConfig } from '@playwright/test';
import type { TestFixtures, WorkerFixtures } from './e2e/extension';

const ci = process.env['CI'] !== undefined;

export default defineConfig<TestFixtures, WorkerFixtures>({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  outputDir: '.e2e/results',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  forbidOnly: ci,
  retries: 0, // a flaky interaction test is a bug to fix, not to retry
  reporter: ci ? [['github'], ['list']] : 'list',
  projects: [
    // Docs answers different shortcuts on a Mac (Option/Cmd) than elsewhere (Ctrl).
    { name: 'docs-mac', testMatch: 'docs.spec.ts', use: { platform: 'mac' } },
    { name: 'docs-win', testMatch: 'docs.spec.ts', use: { platform: 'win' } },
    // Claude Docs moves with the browser's own editing rules, which follow the real OS.
    { name: 'claude-docs', testMatch: 'claude-docs.spec.ts' },
    // Its line commands also follow the platform's paragraph jumps; those run on any OS.
    { name: 'claude-docs-win', testMatch: 'claude-docs.spec.ts', grep: /@any-os/u, use: { platform: 'win' } },
    { name: 'extension', testMatch: 'extension.spec.ts' },
  ],
});
