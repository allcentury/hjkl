// Messages between the content script and the background worker.

/** What the toolbar icon shows for a tab. */
export type TabState = 'inactive' | 'active' | 'paused';

export interface StatusMessage {
  readonly type: 'nvim:status';
  readonly state: Exclude<TabState, 'inactive'>;
}

export interface ToggleMessage {
  readonly type: 'nvim:toggle';
}

const hasType = (m: unknown, type: string): boolean =>
  typeof m === 'object' && m !== null && (m as { type?: unknown }).type === type;

export function isStatusMessage(m: unknown): m is StatusMessage {
  if (!hasType(m, 'nvim:status')) return false;
  const state = (m as { state?: unknown }).state;
  return state === 'active' || state === 'paused';
}

export function isToggleMessage(m: unknown): m is ToggleMessage {
  return hasType(m, 'nvim:toggle');
}
