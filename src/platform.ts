import type { EditorBehavior } from './types';

export function detectMac(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad/i.test(nav.userAgentData?.platform ?? navigator.userAgent);
}

/** Word/paragraph jumps follow the platform's native text editing conventions. */
export function defaultBehavior(isMac: boolean, linePaste: EditorBehavior['linePaste']): EditorBehavior {
  return isMac
    ? { wordStyle: 'end', paraStyle: 'end', linePaste }
    : { wordStyle: 'start', paraStyle: 'start', linePaste };
}
