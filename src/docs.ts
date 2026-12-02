// Everything that knows how Google Docs reacts to input lives here.
//
// Docs renders text on a <canvas> and takes keyboard input through a hidden
// contenteditable inside `iframe.docs-texteventtarget-iframe`. We can't read the
// text, but Docs acts on synthetic keydown events dispatched to that element, so
// every motion is built from the editor's own shortcuts.
import type { Clipboard, Keys, TextReader } from './types';

type KeyName =
  | 'Backspace'
  | 'Tab'
  | 'Enter'
  | 'PageUp'
  | 'PageDown'
  | 'End'
  | 'Home'
  | 'ArrowLeft'
  | 'ArrowUp'
  | 'ArrowRight'
  | 'ArrowDown'
  | 'Delete'
  | '['
  | ']'
  | 'f'
  | 'g'
  | 'z';

const CODES: Readonly<Record<KeyName, readonly [keyCode: number, code: string]>> = {
  Backspace: [8, 'Backspace'],
  Tab: [9, 'Tab'],
  Enter: [13, 'Enter'],
  PageUp: [33, 'PageUp'],
  PageDown: [34, 'PageDown'],
  End: [35, 'End'],
  Home: [36, 'Home'],
  ArrowLeft: [37, 'ArrowLeft'],
  ArrowUp: [38, 'ArrowUp'],
  ArrowRight: [39, 'ArrowRight'],
  ArrowDown: [40, 'ArrowDown'],
  Delete: [46, 'Delete'],
  '[': [219, 'BracketLeft'],
  ']': [221, 'BracketRight'],
  f: [70, 'KeyF'],
  g: [71, 'KeyG'],
  z: [90, 'KeyZ'],
};

interface Mods {
  shift?: boolean;
  ctrl?: boolean;
  alt?: boolean;
  meta?: boolean;
}

export type EditorDocument = () => Document | null;

function targetOf(getDoc: EditorDocument): Element | null {
  const doc = getDoc();
  return doc ? (doc.activeElement ?? doc.body) : null;
}

export function createDocsKeys(getDoc: EditorDocument, isMac: boolean): Keys {
  const mod: keyof Mods = isMac ? 'meta' : 'ctrl'; // Cmd on Mac, Ctrl elsewhere
  const jump: keyof Mods = isMac ? 'alt' : 'ctrl'; // word / paragraph jumps

  const send = (key: KeyName, mods: Mods = {}): void => {
    const el = targetOf(getDoc);
    if (!el) return;
    const [keyCode, code] = CODES[key];
    // Docs reads the legacy keyCode/which fields, which the DOM types mark deprecated.
    const legacy: Record<string, number> = { keyCode, which: keyCode };
    const ev = new KeyboardEvent('keydown', {
      ...legacy,
      key,
      code,
      bubbles: true,
      cancelable: true,
      shiftKey: mods.shift ?? false,
      ctrlKey: mods.ctrl ?? false,
      altKey: mods.alt ?? false,
      metaKey: mods.meta ?? false,
    });
    // Some Chrome versions ignore keyCode/which in the init dict.
    for (const prop of Object.keys(legacy)) Object.defineProperty(ev, prop, { get: () => keyCode });
    el.dispatchEvent(ev);
  };

  const move =
    (key: KeyName, extra: Mods = {}) =>
    (select = false): void => {
      send(key, { ...extra, shift: select });
    };

  return {
    left: move('ArrowLeft'),
    right: move('ArrowRight'),
    up: move('ArrowUp'),
    down: move('ArrowDown'),
    home: move('Home'),
    end: move('End'),
    wordL: move('ArrowLeft', { [jump]: true }),
    wordR: move('ArrowRight', { [jump]: true }),
    paraUp: move('ArrowUp', { [jump]: true }),
    paraDown: move('ArrowDown', { [jump]: true }),
    docStart: isMac ? move('ArrowUp', { meta: true }) : move('Home', { ctrl: true }),
    docEnd: isMac ? move('ArrowDown', { meta: true }) : move('End', { ctrl: true }),
    pageUp: move('PageUp'),
    pageDown: move('PageDown'),
    backspace: () => {
      send('Backspace');
    },
    del: () => {
      send('Delete');
    },
    enter: () => {
      send('Enter');
    },
    undo: () => {
      send('z', { [mod]: true });
    },
    redo: () => {
      send('z', { [mod]: true, shift: true });
    },
    indent: () => {
      send(']', { [mod]: true });
    },
    outdent: () => {
      send('[', { [mod]: true });
    },
    find: () => {
      send('f', { [mod]: true });
    },
    findNext: () => {
      send('g', { [mod]: true });
    },
    findPrev: () => {
      send('g', { [mod]: true, shift: true });
    },
    send: (key) => {
      send(key);
    },
  };
}

/**
 * Reads the selected text by asking Docs to "copy" into a DataTransfer we own.
 * The event is synthetic, so the system clipboard is never touched.
 */
export function createDocsTextReader(getDoc: EditorDocument): TextReader {
  let warned = false;
  return {
    selection: () => {
      const el = targetOf(getDoc);
      if (!el) return null;
      const data = new DataTransfer();
      el.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
      if (data.types.includes('text/plain')) return data.getData('text/plain');
      if (!warned) console.warn('[hjkl] Docs did not fill a synthetic copy event; text-aware motions fall back.');
      warned = true;
      return null;
    },
  };
}

export function createDocsClipboard(getDoc: EditorDocument): Clipboard {
  const insertText = (text: string): void => {
    const el = targetOf(getDoc);
    if (!el || text === '') return;
    const data = new DataTransfer();
    data.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  };
  return {
    // execCommand is deprecated, but it's the only way to trigger Docs' own
    // (formatting-preserving) copy/paste handlers from a content script.
    copy: () => {
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      getDoc()?.execCommand('copy');
    },
    paste: () => {
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      if (getDoc()?.execCommand('paste')) return;
      // Fallback: read plain text and hand it to Docs as a paste event.
      navigator.clipboard.readText().then(insertText, () => undefined);
    },
    insertText,
  };
}
