/// <reference types="node" />
// Builds a loadable extension into dist/.
//   node scripts/build.ts          production build
//   node scripts/build.ts --out d  production build into d/ (default dist/)
//   node scripts/build.ts --watch  dev build: rebuild on change, then tell the
//                                  background worker to reload the extension
//                                  and the tabs it runs in.
import { context, type BuildOptions, type Plugin } from 'esbuild';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { writeIcons } from './icons.ts';
import { isCaptureName, isCaptureUpload } from '../src/dev/capture.ts';

const RELOAD_PORT = 35729;
const SCREENSHOTS = 'store/screenshots';
const dev = process.argv.includes('--watch');
// --verify builds to a throwaway dir so `npm run check` can't clobber a running dev build.
const outArg = process.argv.indexOf('--out');
const DIST = process.argv.includes('--verify')
  ? mkdtempSync(join(tmpdir(), 'hjkl-'))
  : outArg === -1
    ? 'dist'
    : (process.argv[outArg + 1] ?? 'dist');

interface Manifest {
  version?: string;
  description?: string;
  permissions?: string[];
  host_permissions?: string[];
  [key: string]: unknown;
}

const MAX_DESCRIPTION = 132;

const STATIC_FILES = ['src/style.css', 'src/options.html', 'src/options.css'] as const;

function writeStatic(): void {
  const manifest = JSON.parse(readFileSync('manifest.json', 'utf8')) as Manifest;
  // package.json owns the version, so a release bumps one file.
  manifest.version = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;
  // The Chrome Web Store rejects uploads whose description is over 132 characters.
  if ((manifest.description ?? '').length > MAX_DESCRIPTION) {
    throw new Error(`manifest.json description is ${String(manifest.description?.length)} characters; the Web Store allows ${String(MAX_DESCRIPTION)}`);
  }
  // Dev reloads need to find open tabs by URL on any configured site.
  // Screenshots (src/dev/capture.ts) need captureVisibleTab, which needs <all_urls>.
  if (dev) {
    manifest.permissions = [...(manifest.permissions ?? []), 'tabs'];
    manifest.host_permissions = [...(manifest.host_permissions ?? []), '<all_urls>'];
  }
  writeFileSync(`${DIST}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
  for (const file of STATIC_FILES) copyFileSync(file, `${DIST}/${file.replace(/^src\//u, '')}`);
  writeIcons(`${DIST}/icons`);
}

let notify: () => void = () => undefined;

const afterBuild: Plugin = {
  name: 'after-build',
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length > 0) return; // keep the last good build loaded
      writeStatic();
      console.log(`[build] ${new Date().toLocaleTimeString()} ok`);
      notify();
    });
  },
};

const options: BuildOptions = {
  entryPoints: { content: 'src/content.ts', background: 'src/background.ts', options: 'src/options.ts' },
  outdir: DIST,
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  sourcemap: dev ? 'inline' : false,
  define: { __DEV__: String(dev) }, // dev-only code is dropped from production builds
  logLevel: 'warning',
  plugins: [afterBuild],
};

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
const ctx = await context(options);

if (!dev) {
  await ctx.rebuild();
  await ctx.dispose();
  if (process.argv.includes('--verify')) rmSync(DIST, { recursive: true, force: true });
} else {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: RELOAD_PORT });
  let timer: NodeJS.Timeout | undefined;
  const broadcast = (msg: string): void => {
    for (const client of wss.clients) client.send(msg);
  };
  notify = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      broadcast('reload');
    }, 50);
  };
  // Message traffic keeps the MV3 service worker from being suspended.
  setInterval(() => {
    broadcast('ping');
  }, 20_000);
  wss.on('connection', (socket) => {
    console.log('[dev] extension connected');
    socket.on('message', (data) => {
      let msg: unknown;
      try {
        const bytes = Array.isArray(data) ? Buffer.concat(data) : data instanceof ArrayBuffer ? Buffer.from(data) : data;
        msg = JSON.parse(bytes.toString('utf8'));
      } catch {
        return;
      }
      if (!isCaptureUpload(msg) || !isCaptureName(msg.name)) return;
      const png = /^data:image\/png;base64,(.+)$/u.exec(msg.dataUrl)?.[1];
      if (png === undefined) return;
      mkdirSync(SCREENSHOTS, { recursive: true });
      writeFileSync(`${SCREENSHOTS}/${msg.name}.png`, Buffer.from(png, 'base64'));
      console.log(`[dev] saved ${SCREENSHOTS}/${msg.name}.png`);
    });
  });

  await ctx.watch();
  // esbuild only watches the bundle's inputs; also watch the static files.
  for (const file of ['manifest.json', ...STATIC_FILES, 'scripts/icons.ts']) {
    watch(file, () => {
      void ctx.rebuild().catch(() => undefined);
    });
  }
  console.log(`[dev] watching; load unpacked from ./${DIST} (reload server on :${String(RELOAD_PORT)})`);
}
