// Google Docs: keys arrive in Docs' hidden input iframe, and the editor is
// driven through its own keyboard shortcuts (see src/docs.ts).
import { createDocsClipboard, createDocsKeys, createDocsTextReader } from '../docs';
import { defaultBehavior, detectMac } from '../platform';
import type { Adapter } from './adapter';

const IFRAME_SELECTOR = 'iframe.docs-texteventtarget-iframe';

export const googleDocs: Adapter<'google-docs'> = {
  id: 'google-docs',
  name: 'Google Docs',
  frames: 'top', // keys arrive in an iframe, but the adapter runs from the page

  matches: (loc) => loc.hostname === 'docs.google.com' && loc.pathname.startsWith('/document/'),

  connect() {
    // Docs occasionally replaces the iframe, so look it up each time.
    const getDoc = (): Document | null =>
      document.querySelector<HTMLIFrameElement>(IFRAME_SELECTOR)?.contentDocument ?? null;
    const isMac = detectMac();
    return {
      surface: {
        keys: createDocsKeys(getDoc, isMac),
        text: createDocsTextReader(getDoc),
        clip: createDocsClipboard(getDoc),
        behavior: defaultBehavior(isMac, 'insert'),
      },
      source: {
        documents: () => {
          const doc = getDoc();
          return doc ? [doc] : [];
        },
        accepts: () => true, // everything typed into that iframe is for the document
      },
    };
  },
};
