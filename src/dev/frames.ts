// Dev only: report every frame in a tab (address, whether hjkl loaded there,
// its editable elements), to help write adapters. The top frame asks, the
// background worker inspects, and the top frame logs the answer.

export interface FrameReport {
  readonly href: string;
  readonly origin: string;
  readonly hjkl: boolean;
  readonly editables: readonly string[];
  readonly focus: string;
  readonly selection: string;
}

export const FRAMES_REQUEST = 'hjkl:dev-frames';

/** Runs inside each frame (serialised by chrome.scripting, so self-contained). */
function inspect(): FrameReport {
  return {
    href: location.href.split('?')[0] ?? '',
    origin: self.origin,
    hjkl: document.getElementById('hjkl-status') !== null,
    editables: [...document.querySelectorAll<HTMLElement>('[contenteditable]')].map(
      (e) => `${e.tagName.toLowerCase()}.${e.className.slice(0, 60)} [${e.getAttribute('contenteditable') ?? ''}]`,
    ),
    focus: `${document.activeElement?.tagName ?? ''}.${document.activeElement?.className.slice(0, 40) ?? ''} hasFocus=${String(document.hasFocus())}`,
    selection: (() => {
      const sel = document.getSelection();
      if (!sel?.focusNode) return '';
      const text = sel.focusNode.textContent ?? '';
      return `${text.slice(0, sel.focusOffset)}|${text.slice(sel.focusOffset)} [${sel.toString()}]`;
    })(),
  };
}

export async function reportFrames(tabId: number): Promise<unknown> {
  const all = await chrome.scripting
    .executeScript({ target: { tabId, allFrames: true }, func: inspect })
    .catch((e: unknown) => String(e));
  const scripts = await chrome.scripting.getRegisteredContentScripts();
  return { scripts: scripts.map((c) => ({ id: c.id, matches: c.matches, fallback: c.matchOriginAsFallback })), frames: all };
}
