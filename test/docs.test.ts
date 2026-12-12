// @vitest-environment happy-dom
// The shortcuts hjkl sends to Google Docs, per platform, and the synthetic
// copy/paste events it reads and writes text with.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createDocsClipboard, createDocsKeys, createDocsTextReader } from '../src/docs';
import type { Keys } from '../src/types';

/** Every keydown sent to the document, as "Mods+key" with the legacy keyCode. */
function recorder(): { keys: (isMac: boolean) => Keys; log: string[] } {
  const log: string[] = [];
  document.body.innerHTML = '<div contenteditable="true"></div>';
  document.addEventListener('keydown', (e) => {
    const mods = [e.metaKey && 'Cmd', e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Docs reads keyCode
    log.push([...mods, e.key].join('+') + `#${String(e.keyCode)}`);
  });
  return { keys: (isMac) => createDocsKeys(() => document, isMac), log };
}

type Press = (k: Keys) => void;

// [what, mac shortcut, windows shortcut]
const SHORTCUTS: readonly (readonly [string, Press, string, string])[] = [
  ['left', (k) => { k.left(); }, 'ArrowLeft#37', 'ArrowLeft#37'],
  ['select right', (k) => { k.right(true); }, 'Shift+ArrowRight#39', 'Shift+ArrowRight#39'],
  ['up', (k) => { k.up(); }, 'ArrowUp#38', 'ArrowUp#38'],
  ['down', (k) => { k.down(); }, 'ArrowDown#40', 'ArrowDown#40'],
  ['home', (k) => { k.home(); }, 'Home#36', 'Home#36'],
  ['select to end', (k) => { k.end(true); }, 'Shift+End#35', 'Shift+End#35'],
  ['word left', (k) => { k.wordL(); }, 'Alt+ArrowLeft#37', 'Ctrl+ArrowLeft#37'],
  ['word right', (k) => { k.wordR(); }, 'Alt+ArrowRight#39', 'Ctrl+ArrowRight#39'],
  ['select word right', (k) => { k.wordR(true); }, 'Alt+Shift+ArrowRight#39', 'Ctrl+Shift+ArrowRight#39'],
  ['paragraph up', (k) => { k.paraUp(); }, 'Alt+ArrowUp#38', 'Ctrl+ArrowUp#38'],
  ['select paragraph down', (k) => { k.paraDown(true); }, 'Alt+Shift+ArrowDown#40', 'Ctrl+Shift+ArrowDown#40'],
  ['doc start', (k) => { k.docStart(); }, 'Cmd+ArrowUp#38', 'Ctrl+Home#36'],
  ['select to doc end', (k) => { k.docEnd(true); }, 'Cmd+Shift+ArrowDown#40', 'Ctrl+Shift+End#35'],
  ['page up', (k) => { k.pageUp(); }, 'PageUp#33', 'PageUp#33'],
  ['page down', (k) => { k.pageDown(); }, 'PageDown#34', 'PageDown#34'],
  ['backspace', (k) => { k.backspace(); }, 'Backspace#8', 'Backspace#8'],
  ['delete', (k) => { k.del(); }, 'Delete#46', 'Delete#46'],
  ['enter', (k) => { k.enter(); }, 'Enter#13', 'Enter#13'],
  ['undo', (k) => { k.undo(); }, 'Cmd+z#90', 'Ctrl+z#90'],
  ['redo', (k) => { k.redo(); }, 'Cmd+Shift+z#90', 'Ctrl+Shift+z#90'],
  ['indent', (k) => { k.indent(); }, 'Cmd+]#221', 'Ctrl+]#221'],
  ['outdent', (k) => { k.outdent(); }, 'Cmd+[#219', 'Ctrl+[#219'],
  ['find', (k) => { k.find(); }, 'Cmd+f#70', 'Ctrl+f#70'],
  ['find next', (k) => { k.findNext(); }, 'Cmd+g#71', 'Ctrl+g#71'],
  ['find previous', (k) => { k.findPrev(); }, 'Cmd+Shift+g#71', 'Ctrl+Shift+g#71'],
  ['replay Tab', (k) => { k.send('Tab'); }, 'Tab#9', 'Tab#9'],
];

describe('createDocsKeys', () => {
  for (const [what, press, mac, win] of SHORTCUTS) {
    test(`${what}: ${mac} on Mac, ${win} elsewhere`, () => {
      const { keys, log } = recorder();
      press(keys(true));
      press(keys(false));
      expect(log).toEqual([mac, win]);
    });
  }

  test('keys go to the focused element, as cancelable bubbling events', () => {
    const { keys } = recorder();
    const editor = document.querySelector('[contenteditable]');
    if (!(editor instanceof HTMLElement)) throw new Error('no editor');
    editor.focus();
    const seen: KeyboardEvent[] = [];
    editor.addEventListener('keydown', (e) => seen.push(e));
    keys(true).left();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.bubbles).toBe(true);
    expect(seen[0]?.cancelable).toBe(true);
  });

  test('does nothing while the input frame is missing', () => {
    const keys = createDocsKeys(() => null, true);
    expect(() => {
      keys.left();
      keys.undo();
    }).not.toThrow();
  });
});

describe('createDocsTextReader', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('reads the text Docs puts in a synthetic copy event', () => {
    document.body.innerHTML = '';
    const onCopy = (e: ClipboardEvent): void => {
      e.clipboardData?.setData('text/plain', 'hello');
      e.preventDefault();
    };
    document.addEventListener('copy', onCopy);
    try {
      expect(createDocsTextReader(() => document).selection()).toBe('hello');
    } finally {
      document.removeEventListener('copy', onCopy);
    }
  });

  test('returns null, and warns once, when Docs leaves the event empty', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const reader = createDocsTextReader(() => document);
    expect(reader.selection()).toBeNull();
    expect(reader.selection()).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('returns null while the input frame is missing', () => {
    expect(createDocsTextReader(() => null).selection()).toBeNull();
  });
});

describe('createDocsClipboard', () => {
  test('insertText hands Docs a paste event with the text', () => {
    const pasted: string[] = [];
    const onPaste = (e: ClipboardEvent): void => {
      pasted.push(e.clipboardData?.getData('text/plain') ?? '');
    };
    document.addEventListener('paste', onPaste);
    try {
      const clip = createDocsClipboard(() => document);
      clip.insertText('x y');
      clip.insertText(''); // nothing to insert: no event
      expect(pasted).toEqual(['x y']);
    } finally {
      document.removeEventListener('paste', onPaste);
    }
  });
});
