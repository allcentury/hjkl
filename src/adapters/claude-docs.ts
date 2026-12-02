// Claude Docs (claude.ai/artifact/... links). The page itself is a shell; the
// document is a contenteditable editor in a frame on
// <id>.frame.claudeusercontent.com, so that frame is what this adapter matches.
// It's driven through the DOM's own editing primitives (see src/editable.ts).
import { createEditableClipboard, createEditableKeys, createEditableTextReader } from '../editable';
import { defaultBehavior, detectMac } from '../platform';
import type { Adapter } from './adapter';

const EDITABLE = '[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';

/** A keydown in an editable region that isn't a small form field (comment box, search). */
function inEditor(e: KeyboardEvent): boolean {
  const t = e.target;
  return t instanceof HTMLElement && t.isContentEditable && t.closest('form') === null;
}

export const claudeDocs: Adapter<'claude-docs'> = {
  id: 'claude-docs',
  name: 'Claude Docs',
  frames: 'all',

  matches: (loc) => loc.hostname.endsWith('.frame.claudeusercontent.com'),

  connect() {
    const isMac = detectMac();
    return {
      surface: {
        keys: createEditableKeys(document, isMac),
        text: createEditableTextReader(document),
        clip: createEditableClipboard(document),
        behavior: defaultBehavior(isMac, 'split'),
      },
      source: {
        documents: () => (document.querySelector(EDITABLE) ? [document] : []),
        accepts: inEditor,
      },
    };
  },
};
