// The extension around the editors: content-script registration, the toolbar
// icon's state per tab, toggling, and the settings page.
import { CLAUDE_CHAT_URL, clickToolbarIcon, DOCS_URL, expect, test, TITLE, toolbar } from './extension';

test('registers the content script for the built-in sites', async ({ serviceWorker }) => {
  const scripts = await serviceWorker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
  const byId = Object.fromEntries(scripts.map((s) => [s.id, s]));
  // Paths match normally; whole-origin sites also reach the about:srcdoc frames they create.
  expect(byId['nvim']?.matches).toEqual(['https://docs.google.com/document/*']);
  expect([...(byId['nvim-frames']?.matches ?? [])].sort()).toEqual(['https://*.frame.claudeusercontent.com/*', 'https://claude.ai/*']);
  expect(byId['nvim-frames']?.matchOriginAsFallback).toBe(true);
  for (const s of scripts) {
    expect(s.allFrames).toBe(true);
    expect(s.js).toEqual(['content.js']);
  }
});

test.describe('toolbar icon', () => {
  test('on in Docs; the badge and a toggle message turn it off and on', async ({ docs, serviceWorker }) => {
    await docs.goto();
    await expect.poll(() => toolbar(serviceWorker, DOCS_URL)).toEqual({ title: expect.stringMatching(TITLE.active), badge: '' });

    await docs.badge.click();
    await expect.poll(() => toolbar(serviceWorker, DOCS_URL)).toEqual({ title: expect.stringMatching(TITLE.paused), badge: 'off' });

    expect(await clickToolbarIcon(serviceWorker, DOCS_URL)).toEqual({ handled: true });
    await expect(docs.badge).toHaveText('NORMAL');
    await expect.poll(() => toolbar(serviceWorker, DOCS_URL)).toEqual({ title: expect.stringMatching(TITLE.active), badge: '' });
  });

  test('on in the Claude Docs editor frame', async ({ claude, serviceWorker }) => {
    await claude.goto();
    await expect.poll(async () => (await toolbar(serviceWorker, 'https://claude.ai/artifact/e2e')).title).toMatch(TITLE.active);
  });

  test('grey on a page with no editor, which nothing answers to', async ({ page, serviceWorker }) => {
    await page.goto(CLAUDE_CHAT_URL);
    await page.locator('#chat').focus();
    await page.keyboard.type('jjx');
    await expect(page.locator('#chat')).toHaveValue('jjx');
    await expect(page.locator('#hjkl-status')).toHaveCount(0);
    expect((await toolbar(serviceWorker, CLAUDE_CHAT_URL)).title).toMatch(TITLE.inactive);
    // Nothing answers, so a toolbar click opens the settings instead.
    expect(await clickToolbarIcon(serviceWorker, CLAUDE_CHAT_URL)).toBeNull();
  });
});

test.describe('settings page', () => {
  test.afterEach(async ({ serviceWorker }) => {
    await serviceWorker.evaluate(() => chrome.storage.sync.clear());
  });

  test('lists the built-in sites', async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    const sites = page.locator('#sites li');
    await expect(sites).toHaveCount(3);
    await expect(sites.nth(0)).toContainText('https://docs.google.com/document/*');
    await expect(sites.nth(0)).toContainText('built in');
    await expect(sites.locator('button')).toHaveCount(0); // built-ins can't be removed
  });

  test('rejects what is not a site', async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.locator('#pattern').fill('ftp://example.com');
    await page.getByRole('button', { name: 'Add site' }).click();
    await expect(page.locator('#error')).toContainText("isn't a site address");
  });

  test('shows a saved site without permission, and removes it', async ({ page, extensionId, serviceWorker }) => {
    // Granting a site needs Chrome's permission prompt, which a test can't click;
    // a site saved without its permission is what's left after it's revoked.
    await serviceWorker.evaluate(() => chrome.storage.sync.set({ settings: { sites: ['https://example.com/*'] } }));
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    const site = page.locator('#sites li', { hasText: 'https://example.com/*' });
    await expect(site).toContainText('no permission');
    await site.getByRole('button', { name: 'Remove' }).click();
    await expect(site).toHaveCount(0);
    expect(await serviceWorker.evaluate(() => chrome.storage.sync.get('settings'))).toEqual({ settings: { sites: [] } });
  });
});
