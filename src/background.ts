// Background service worker: registers the content script for the sites in
// the settings, drives the toolbar icon, and handles icon clicks.
import { isStatusMessage, type TabState, type ToggleMessage } from './messages';
import { allSites, loadSettings, onSettingsChanged, originOf, type Settings } from './settings';
import { startDevReload } from './dev/reload';
import { FRAMES_REQUEST, reportFrames } from './dev/frames';
import { isCaptureName, isCaptureRequest, type CaptureUpload } from './dev/capture';

declare const __DEV__: boolean;

const SCRIPT_ID = 'nvim';
const ICON_SIZES = [16, 32, 48, 128] as const;
const iconPaths = (variant: 'active' | 'inactive'): Record<string, string> =>
  Object.fromEntries(ICON_SIZES.map((s) => [String(s), `icons/${variant}-${String(s)}.png`]));

const TITLES: Readonly<Record<TabState, string>> = {
  inactive: 'Vim not available on this page (click for settings)',
  active: 'Vim is on (click to turn off)',
  paused: 'Vim is off (click to turn on)',
};

async function setTabState(tabId: number, state: TabState): Promise<void> {
  await Promise.all([
    chrome.action.setIcon({ tabId, path: iconPaths(state === 'active' ? 'active' : 'inactive') }),
    chrome.action.setBadgeText({ tabId, text: state === 'paused' ? 'off' : '' }),
    chrome.action.setTitle({ tabId, title: TITLES[state] }),
  ]);
}

/** Built-in sites, plus the person's sites that Chrome has granted permission for. */
async function grantedSites(settings: Settings): Promise<string[]> {
  const checks = await Promise.all(
    allSites(settings).map(async (p) => ((await chrome.permissions.contains({ origins: [originOf(p)] })) ? p : null)),
  );
  return checks.filter((p): p is string => p !== null);
}

/**
 * Two registrations: sites matching whole origins (path "/*") also run in
 * about:srcdoc / blob: frames those origins create, which is where some
 * editors live (Claude Docs). Chrome only allows that for whole-origin patterns.
 */
const SCRIPTS = { paths: SCRIPT_ID, origins: `${SCRIPT_ID}-frames` } as const;
const wholeOrigin = (pattern: string): boolean => /^[^:]+:\/\/[^/]+\/\*$/u.test(pattern);

async function registerContentScript(sites: readonly string[]): Promise<void> {
  const ids = Object.values(SCRIPTS);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids });
  if (existing.length > 0) await chrome.scripting.unregisterContentScripts({ ids: existing.map((s) => s.id) });
  const base = { js: ['content.js'], css: ['style.css'], runAt: 'document_idle' as const, allFrames: true };
  const origins = sites.filter(wholeOrigin);
  const paths = sites.filter((s) => !wholeOrigin(s));
  const scripts: chrome.scripting.RegisteredContentScript[] = [];
  if (paths.length > 0) scripts.push({ ...base, id: SCRIPTS.paths, matches: paths });
  if (origins.length > 0) scripts.push({ ...base, id: SCRIPTS.origins, matches: origins, matchOriginAsFallback: true });
  if (scripts.length > 0) await chrome.scripting.registerContentScripts(scripts);
}

/** Registered scripts only reach pages loaded afterwards, so inject into open tabs too. */
async function injectIntoOpenTabs(sites: readonly string[], skip: readonly string[] = []): Promise<void> {
  if (sites.length === 0) return;
  const tabs = await chrome.tabs.query({ url: [...sites] });
  const skipIds = new Set(
    skip.length > 0 ? (await chrome.tabs.query({ url: [...skip] })).map((t) => t.id) : [],
  );
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id === undefined || skipIds.has(tab.id)) return;
      const target = { tabId: tab.id, allFrames: true };
      await chrome.scripting.insertCSS({ target, files: ['style.css'] }).catch(() => undefined);
      await chrome.scripting.executeScript({ target, files: ['content.js'] }).catch(() => undefined);
    }),
  );
}

let currentSites: string[] = [];

async function sync(): Promise<string[]> {
  const sites = await grantedSites(await loadSettings());
  await registerContentScript(sites);
  currentSites = sites;
  return sites;
}

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    const sites = await sync();
    if (__DEV__) {
      // Dev reloads: reload the tabs so they start from a clean page.
      const tabs = await chrome.tabs.query({ url: sites });
      await Promise.all(tabs.flatMap((t) => (t.id === undefined ? [] : [chrome.tabs.reload(t.id)])));
    } else {
      await injectIntoOpenTabs(sites);
    }
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void sync();
});

onSettingsChanged(() => {
  void (async () => {
    const before = currentSites;
    const after = await sync();
    await injectIntoOpenTabs(
      after.filter((s) => !before.includes(s)),
      before,
    );
  })();
});

// Removing a site's permission in chrome://extensions should stop the script there too.
chrome.permissions.onRemoved.addListener(() => {
  void sync();
});

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
  const tabId = sender.tab?.id;
  if (tabId === undefined) return;
  if (isStatusMessage(msg)) void setTabState(tabId, msg.state);
  if (__DEV__ && isCaptureRequest(msg)) {
    const windowId = sender.tab?.windowId;
    if (windowId === undefined) return undefined;
    void capture(windowId, msg.name).then(sendResponse, (e: unknown) => {
      sendResponse(String(e));
    });
    return true;
  }
  if (__DEV__ && msg === FRAMES_REQUEST) {
    void reportFrames(tabId).then(sendResponse);
    return true; // answering asynchronously
  }
  return undefined;
});

// A navigation starts a new page: grey until its content script reports in.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'loading') void setTabState(tabId, 'inactive');
});

chrome.action.onClicked.addListener((tab) => {
  void (async () => {
    if (tab.id === undefined) return;
    const toggle: ToggleMessage = { type: 'nvim:toggle' };
    const reply: unknown = await chrome.tabs.sendMessage(tab.id, toggle).catch(() => null);
    const handled = typeof reply === 'object' && reply !== null && (reply as { handled?: unknown }).handled === true;
    if (!handled) await chrome.runtime.openOptionsPage();
  })();
});

const sendToDevServer = __DEV__ ? startDevReload() : () => false;

/** Dev only: capture the visible tab and hand it to the dev server to save. */
async function capture(windowId: number, name: string): Promise<string> {
  if (!isCaptureName(name)) return `bad name: ${name}`;
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  const upload: CaptureUpload = { type: 'capture', name, dataUrl };
  return sendToDevServer(JSON.stringify(upload)) ? `saved ${name}` : 'dev server not connected';
}
