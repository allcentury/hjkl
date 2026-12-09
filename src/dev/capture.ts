// Dev only: screenshots for the store listing and README. In a page, run
//   window.postMessage('hjkl:capture:<name>', '*')
// and the visible tab is saved by `npm run dev` as store/screenshots/<name>.png.
// The page asks (content script), the background worker captures the tab, and
// the dev server (scripts/build.ts) writes the file.

export const CAPTURE_PREFIX = 'hjkl:capture:';

export interface CaptureRequest {
  readonly type: 'hjkl:dev-capture';
  readonly name: string;
}

/** What the background worker sends the dev server. */
export interface CaptureUpload {
  readonly type: 'capture';
  readonly name: string;
  readonly dataUrl: string;
}

/** Lower-case words and dashes: safe as a file name. */
export const isCaptureName = (name: string): boolean => /^[a-z0-9][a-z0-9-]{0,63}$/u.test(name);

export function isCaptureRequest(msg: unknown): msg is CaptureRequest {
  return (
    typeof msg === 'object' &&
    msg !== null &&
    (msg as { type?: unknown }).type === 'hjkl:dev-capture' &&
    typeof (msg as { name?: unknown }).name === 'string'
  );
}

export function isCaptureUpload(msg: unknown): msg is CaptureUpload {
  if (typeof msg !== 'object' || msg === null) return false;
  const m = msg as { type?: unknown; name?: unknown; dataUrl?: unknown };
  return m.type === 'capture' && typeof m.name === 'string' && typeof m.dataUrl === 'string';
}
