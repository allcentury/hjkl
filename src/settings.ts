// User settings, stored in chrome.storage.sync. Pure helpers are unit-tested;
// the storage functions are thin wrappers.

export interface Settings {
  /** Chrome match patterns for pages where the extension loads. */
  /** Sites the person added, beyond BUILT_IN_SITES. */
  readonly sites: readonly string[];
}

/**
 * Sites with a built-in adapter. They're always on: their permission comes
 * with the extension (manifest host_permissions) and isn't stored in settings.
 * Claude Docs render in a frame on claudeusercontent.com, so that's here too.
 */
export const BUILT_IN_SITES: readonly string[] = [
  'https://docs.google.com/document/*',
  'https://claude.ai/*',
  'https://*.frame.claudeusercontent.com/*',
];
export const DEFAULT_SETTINGS: Settings = { sites: [] };

/** Every site the content script should load on: built-ins first, then the person's. */
export function allSites(settings: Settings): string[] {
  return [...new Set([...BUILT_IN_SITES, ...settings.sites])];
}
const KEY = 'settings';

// https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns
const MATCH_PATTERN = /^(\*|https?):\/\/(\*|\*\.[^/*]+|[^/*]+)(\/.*)$/u;

export function isValidMatchPattern(pattern: string): boolean {
  return MATCH_PATTERN.test(pattern);
}

/**
 * Turn what a person types ("claude.ai", "https://cursor.com/agents") into a
 * match pattern, or null if it can't be one.
 */
export function toMatchPattern(input: string): string | null {
  let p = input.trim();
  if (p === '') return null;
  const scheme = /^(\*|[a-z][a-z0-9+.-]*):\/\//iu.exec(p)?.[1];
  if (scheme === undefined) p = 'https://' + p;
  else if (!/^(\*|https?)$/u.test(scheme)) return null; // only web pages
  if (!/^[^:]+:\/\/[^/]+\//u.test(p)) p += '/';
  if (p.endsWith('/')) p += '*';
  return isValidMatchPattern(p) ? p : null;
}

/** The origin part of a match pattern, which is what Chrome grants permission for. */
export function originOf(pattern: string): string {
  const m = MATCH_PATTERN.exec(pattern);
  return m ? `${m[1] ?? '*'}://${m[2] ?? '*'}/*` : pattern;
}

function parse(raw: unknown): Settings {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS;
  const sites: unknown = (raw as { sites?: unknown }).sites;
  if (!Array.isArray(sites)) return DEFAULT_SETTINGS;
  return { sites: sites.filter((s): s is string => typeof s === 'string' && isValidMatchPattern(s)) };
}

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get(KEY);
  return parse(stored[KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.sync.set({ [KEY]: settings });
}

export function onSettingsChanged(listener: (s: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[KEY];
    if (area === 'sync' && change) listener(parse(change.newValue));
  });
}
