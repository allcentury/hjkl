// Content-script entry. It runs on every site in the settings (in every
// frame), picks the adapter for the page's editor if there is one, and keeps
// the toolbar icon up to date through the background worker.
import { adapterFor } from './adapters';
import type { PageLocation } from './adapters/adapter';
import { isToggleMessage, type StatusMessage } from './messages';
import { startVim, type VimHandle } from './runtime';
import { FRAMES_REQUEST } from './dev/frames';
import { CAPTURE_PREFIX, type CaptureRequest } from './dev/capture';

declare const __DEV__: boolean;

/**
 * An about:srcdoc or blob: frame has no hostname of its own; match on the
 * origin that made it. A sandboxed one reports its origin as "null", so fall
 * back to the parent frame's origin.
 */
function pageLocation(): PageLocation {
  if (location.protocol !== 'about:' && location.protocol !== 'blob:') return location;
  const origin = self.origin !== 'null' ? self.origin : location.ancestorOrigins[0];
  if (origin === undefined) return location;
  try {
    return new URL(origin);
  } catch {
    return location;
  }
}

const page = pageLocation();
const adapter = adapterFor(page, window.top === window);
if (__DEV__) {
  // Dev builds report every frame (address, editables, focus, selection) to the
  // top frame's console when the page runs window.postMessage('hjkl:frames', '*'),
  // to help write adapters.
  const report = (): void => {
    chrome.runtime.sendMessage(FRAMES_REQUEST).then(
      (frames: unknown) => {
        console.info('[hjkl] frames', JSON.stringify(frames, null, 1));
      },
      () => undefined,
    );
  };
  // ...and window.postMessage('hjkl:capture:<name>', '*') saves a screenshot
  // of the tab (see src/dev/capture.ts).
  const capture = (name: string): void => {
    const req: CaptureRequest = { type: 'hjkl:dev-capture', name };
    chrome.runtime.sendMessage(req).then(
      (result: unknown) => {
        console.info('[hjkl] capture', result);
      },
      () => undefined,
    );
  };
  if (window.top === window) {
    window.addEventListener('message', (e: MessageEvent<unknown>) => {
      if (e.data === 'hjkl:frames') report();
      if (typeof e.data === 'string' && e.data.startsWith(CAPTURE_PREFIX)) capture(e.data.slice(CAPTURE_PREFIX.length));
    });
  }
}

let handle: VimHandle | null = null;

if (adapter) {
  handle = startVim(adapter, (enabled) => {
    const msg: StatusMessage = { type: 'nvim:status', state: enabled ? 'active' : 'paused' };
    chrome.runtime.sendMessage(msg).catch(() => undefined); // the worker may be restarting
  });
}

chrome.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
  // Only the frame running vim answers; if none does, the click opens the settings.
  if (!isToggleMessage(msg) || !handle) return;
  handle.toggle();
  sendResponse({ handled: true });
});
