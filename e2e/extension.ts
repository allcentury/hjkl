/// <reference types="node" />
// Playwright fixtures for the interaction tests: Chromium with the built
// extension loaded, the real site addresses routed to local fixture pages, and
// helpers to drive and read them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect, test as base, type BrowserContext, type Frame, type Locator, type Page, type Worker } from '@playwright/test';
import type { TabState, ToggleMessage } from '../src/messages';
import './fixtures/api';
import { BUILT_FIXTURES, EXTENSION_DIR, FIXTURES } from './paths';

export const DOCS_URL = 'https://docs.google.com/document/d/e2e/edit';
export const CLAUDE_URL = 'https://claude.ai/artifact/e2e';
/** A claude.ai page with no editor: the extension loads, vim stays off. */
export const CLAUDE_CHAT_URL = 'https://claude.ai/new';

/** 'native': whatever this machine is. 'mac' / 'win': pretend, via the user agent. */
export type Platform = 'mac' | 'win' | 'native';

const USER_AGENTS: Readonly<Record<Exclude<Platform, 'native'>, string>> = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};

const html = (file: string): { contentType: string; body: Buffer } => ({
  contentType: 'text/html; charset=utf-8',
  body: readFileSync(join(FIXTURES, file)),
});
const script = (file: string): { contentType: string; body: Buffer } => ({
  contentType: 'text/javascript; charset=utf-8',
  body: readFileSync(join(BUILT_FIXTURES, file)),
});

/** Serve the fixtures at the real addresses; nothing reaches the network. */
async function routeFixtures(ctx: BrowserContext): Promise<void> {
  // Routes registered later win, so the catch-all goes first.
  await ctx.route(/^https?:\/\//u, (r) => r.abort('blockedbyclient'));
  await ctx.route('https://docs.google.com/**', (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname === '/e2e/docs-page.js') return r.fulfill(script('docs-page.js'));
    if (pathname.startsWith('/document/')) return r.fulfill(html('docs.html'));
    return r.fulfill({ status: 404 });
  });
  await ctx.route('https://claude.ai/**', (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname === '/artifact/e2e') return r.fulfill(html('claude-page.html'));
    return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Claude</title><textarea id="chat"></textarea>' });
  });
  await ctx.route('https://e2e.frame.claudeusercontent.com/**', (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname !== '/_t') return r.fulfill({ status: 404 });
    // Inline the editor into the srcdoc attribute: escaped for JS, then for a single-quoted attribute.
    const editor = readFileSync(join(BUILT_FIXTURES, 'claude-editor.js'), 'utf8')
      .replaceAll('</', '<\\/')
      .replaceAll('&', '&amp;')
      .replaceAll("'", '&#39;');
    const page = readFileSync(join(FIXTURES, 'claude-frame.html'), 'utf8').replace('__EDITOR_SCRIPT__', () => editor);
    return r.fulfill({ contentType: 'text/html; charset=utf-8', body: page });
  });
}

const NAMED: Readonly<Record<string, string>> = { Esc: 'Escape', CR: 'Enter', BS: 'Backspace' };

/** "d2w<Esc><C-r>" -> keys for Playwright's keyboard.press. */
export function presses(keys: string): string[] {
  return (keys.match(/<[^>]+>|./gu) ?? []).map((k) => {
    if (k.length === 1) return k;
    const name = k.slice(1, -1);
    const ctrl = /^C-(.)$/u.exec(name)?.[1];
    if (ctrl !== undefined) return `Control+${ctrl}`;
    return NAMED[name] ?? name; // anything else is already a Playwright key name
  });
}

async function press(page: Page, keys: string): Promise<void> {
  for (const k of presses(keys)) await page.keyboard.press(k);
}

/** The toolbar icon's state for the tab showing `url`, read from the service worker. */
export async function toolbar(worker: Worker, url: string): Promise<{ title: string; badge: string }> {
  return worker.evaluate(async (u) => {
    const [tab] = await chrome.tabs.query({ url: u });
    if (tab?.id === undefined) throw new Error(`no tab at ${u}`);
    return {
      title: await chrome.action.getTitle({ tabId: tab.id }),
      badge: await chrome.action.getBadgeText({ tabId: tab.id }),
    };
  }, url);
}

/** Send the tab at `url` what a click on the toolbar icon sends; returns its reply, or null if nothing answered. */
export async function clickToolbarIcon(worker: Worker, url: string): Promise<unknown> {
  return worker.evaluate(async (u): Promise<unknown> => {
    const [tab] = await chrome.tabs.query({ url: u });
    if (tab?.id === undefined) throw new Error(`no tab at ${u}`);
    const toggle: ToggleMessage = { type: 'nvim:toggle' };
    const reply: unknown = await chrome.tabs.sendMessage(tab.id, toggle).catch(() => null);
    return reply ?? null;
  }, url);
}

/** What the toolbar title says in each state (src/background.ts). */
export const TITLE: Readonly<Record<TabState, RegExp>> = {
  inactive: /not available/u,
  active: /Vim is on/u,
  paused: /Vim is off/u,
};

/** The fake Google Docs page. */
export class DocsPage {
  readonly badge: Locator;

  constructor(readonly page: Page) {
    this.badge = page.locator('#hjkl-status');
  }

  /** Load the page and wait for vim to start. */
  async goto(): Promise<void> {
    await this.page.goto(DOCS_URL);
    await expect(this.badge).toHaveText('NORMAL');
    await this.focus();
  }

  /** Put the keyboard focus where Docs has it: in the input frame. */
  async focus(): Promise<void> {
    await this.page.frameLocator('iframe.docs-texteventtarget-iframe').locator('[contenteditable]').focus();
  }

  async load(spec: string): Promise<void> {
    await this.page.evaluate((s) => window.__docs?.load(s), spec);
  }

  async type(keys: string): Promise<void> {
    await press(this.page, keys);
  }

  async show(): Promise<string> {
    return this.page.evaluate(() => window.__docs?.show() ?? '(no fixture)');
  }

  /** What reached the "editor": real keys vim let through, unrecognised shortcuts, find calls. */
  async log(): Promise<{ platform: string; typed: string[]; leaked: string[]; unknown: string[]; events: string[] }> {
    return this.page.evaluate(() => {
      const d = window.__docs;
      if (!d) throw new Error('no fixture');
      return { platform: d.platform, typed: [...d.typed], leaked: [...d.leaked], unknown: [...d.unknown], events: [...d.events] };
    });
  }

  /** Load `spec`, type `keys` (ending in normal mode), and return the document. */
  async run(spec: string, keys: string): Promise<string> {
    await this.load(spec);
    await this.type(keys);
    const { leaked, unknown } = await this.log();
    expect(unknown, 'shortcuts this platform\'s Docs would not understand').toEqual([]);
    expect(leaked, 'keys that leaked through to Docs outside insert mode').toEqual([]);
    return this.show();
  }
}

/** The fake Claude Docs page: claude.ai, a claudeusercontent.com frame, and the editor in a sandboxed srcdoc frame. */
export class ClaudePage {
  readonly badge: Locator;
  readonly editor: Locator;
  private frame: Frame | null = null;

  constructor(readonly page: Page) {
    const inner = page.frameLocator('#frame').frameLocator('#doc');
    this.badge = inner.locator('#hjkl-status');
    this.editor = inner.locator('.ProseMirror');
  }

  async goto(): Promise<void> {
    await this.page.goto(CLAUDE_URL);
    await expect(this.badge).toHaveText('NORMAL');
    await expect.poll(() => this.page.frames().find((f) => f.url() === 'about:srcdoc') !== undefined).toBe(true);
    this.frame = this.page.frames().find((f) => f.url() === 'about:srcdoc') ?? null;
    await this.editorFrame().waitForFunction(() => window.__editor !== undefined);
    await this.editor.focus();
    await this.editorFrame().waitForFunction(() => window.__editor?.settled() === true);
  }

  editorFrame(): Frame {
    if (!this.frame) throw new Error('call goto() first');
    return this.frame;
  }

  async load(spec: string): Promise<void> {
    await this.editorFrame().evaluate((s) => window.__editor?.load(s), spec);
  }

  async type(keys: string): Promise<void> {
    await press(this.page, keys);
  }

  async show(): Promise<string> {
    return this.editorFrame().evaluate(() => window.__editor?.show() ?? '(no fixture)');
  }

  async run(spec: string, keys: string): Promise<string> {
    await this.load(spec);
    await this.type(keys);
    return this.show();
  }
}

export interface WorkerFixtures {
  platform: Platform;
  extensionContext: BrowserContext;
  /** The extension's service worker, once it has registered its content scripts. */
  serviceWorker: Worker;
  extensionId: string;
}

export interface TestFixtures {
  docs: DocsPage;
  claude: ClaudePage;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  platform: ['native', { option: true, scope: 'worker' }],

  extensionContext: [
    async ({ platform, headless }, use) => {
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium', // the full browser, which (unlike the headless shell) runs extensions
        headless, // npm run test:e2e -- --headed to watch
        args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
        ...(platform === 'native' ? {} : { userAgent: USER_AGENTS[platform] }),
      });
      await routeFixtures(ctx);
      // Content scripts are registered on install; pages opened before that get none.
      const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
      await expect
        .poll(() => worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length))
        .toBeGreaterThan(0);
      await use(ctx);
      await ctx.close();
    },
    { scope: 'worker' },
  ],

  serviceWorker: [
    async ({ extensionContext }, use) => {
      const [worker] = extensionContext.serviceWorkers();
      if (!worker) throw new Error('the extension has no service worker');
      await use(worker);
    },
    { scope: 'worker' },
  ],

  extensionId: [
    async ({ serviceWorker }, use) => {
      await use(new URL(serviceWorker.url()).host);
    },
    { scope: 'worker' },
  ],

  // Every test gets a fresh tab in the worker's browser.
  page: async ({ extensionContext }, use) => {
    const page = await extensionContext.newPage();
    await use(page);
    await page.close();
  },

  docs: async ({ page }, use) => {
    await use(new DocsPage(page));
  },

  claude: async ({ page }, use) => {
    await use(new ClaudePage(page));
  },
});

export { expect };
