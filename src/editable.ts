// Drives a contenteditable editor (ProseMirror, Lexical, Slate, plain
// contenteditable...) with the DOM's own editing primitives:
//   - caret movement: Selection.modify, which follows the platform's native
//     word/line/paragraph rules the way arrow keys do;
//   - edits: execCommand, which editors see as ordinary input events;
//   - editor shortcuts (undo, indent): synthetic keydowns the editor's own
//     keymap handles, with execCommand as the fallback.
import type { Clipboard, Keys, ReplayKey, TextReader } from './types';

type Direction = 'forward' | 'backward';
type Granularity = 'character' | 'word' | 'line' | 'lineboundary' | 'paragraphboundary' | 'documentboundary';

interface Mods {
  readonly shift?: boolean;
  readonly mod?: boolean; // Cmd on Mac, Ctrl elsewhere
}

/** The element being edited: the editing host that has focus. */
function host(doc: Document): HTMLElement | null {
  const el = doc.activeElement;
  return el instanceof HTMLElement && el.isContentEditable ? el : null;
}

/**
 * Editors like ProseMirror copy the DOM selection into their own state when
 * the browser fires `selectionchange`, which it does asynchronously. Until
 * then an edit would act on the old position, and the editor may even write
 * its old selection back over the DOM's (ProseMirror does, shortly after it
 * gains focus). So announce every change ourselves; editors handle it
 * synchronously.
 */
function syncSelection(doc: Document): void {
  doc.dispatchEvent(new Event('selectionchange'));
}

/* eslint-disable @typescript-eslint/no-deprecated -- execCommand is how a
   script performs edits that editors treat as user input. */
function exec(doc: Document, command: string, value?: string): boolean {
  syncSelection(doc);
  return doc.execCommand(command, false, value);
}
/* eslint-enable @typescript-eslint/no-deprecated */

export function createEditableKeys(doc: Document, isMac: boolean): Keys {
  const sel = (): Selection | null => doc.getSelection();

  const modify = (select: boolean, dir: Direction, unit: Granularity): void => {
    const s = sel();
    if (!s) return;
    // An arrow key on a selection collapses it to that side; modify() doesn't.
    if (!select && unit === 'character' && !s.isCollapsed) {
      if (dir === 'backward') s.collapseToStart();
      else s.collapseToEnd();
    } else {
      s.modify(select ? 'extend' : 'move', dir, unit);
    }
    // Tell the editor now: until it knows, it may write its old selection back.
    syncSelection(doc);
  };

  /**
   * Native paragraph jumps, matching the behavior this adapter reports
   * (platform.ts defaultBehavior). Up, everywhere: to the start of this
   * paragraph, or of the previous one when already there. Down on a Mac
   * (Alt+Down): to the end of this paragraph, or of the next one when already
   * there. Down elsewhere (Ctrl+Down): to the start of the next paragraph.
   * Stepping one character before the boundary covers "already there" without
   * comparing positions, which editors may re-express on other nodes.
   */
  const para = (select: boolean, dir: Direction): void => {
    const s = sel();
    if (!s) return;
    const how = select ? 'extend' : 'move';
    if (dir === 'forward' && !isMac) {
      s.modify(how, 'forward', 'paragraphboundary');
      s.modify(how, 'forward', 'character');
    } else {
      s.modify(how, dir, 'character');
      s.modify(how, dir, 'paragraphboundary');
    }
    syncSelection(doc);
  };

  /** Dispatch a shortcut to the editor's keymap; true if the editor handled it. */
  const key = (k: string, code: string, mods: Mods = {}): boolean => {
    const el = host(doc);
    if (!el) return false;
    syncSelection(doc);
    const ev = new KeyboardEvent('keydown', {
      key: k,
      code,
      bubbles: true,
      cancelable: true,
      shiftKey: mods.shift ?? false,
      metaKey: (mods.mod ?? false) && isMac,
      ctrlKey: (mods.mod ?? false) && !isMac,
    });
    el.dispatchEvent(ev);
    return ev.defaultPrevented; // true when the editor handled it
  };

  const move =
    (dir: Direction, unit: Granularity) =>
    (select = false): void => {
      modify(select, dir, unit);
    };

  const lines = (dir: Direction, n: number) => (select = false) => {
    for (let i = 0; i < n; i++) modify(select, dir, 'line');
  };

  const send = (k: ReplayKey): void => {
    switch (k) {
      // The editor's own command first (it deletes selections and joins blocks
      // cleanly); the browser's native edit when the keymap leaves it to us.
      case 'Backspace':
        if (!key('Backspace', 'Backspace')) exec(doc, 'delete');
        return;
      case 'Delete':
        if (!key('Delete', 'Delete')) exec(doc, 'forwardDelete');
        return;
      case 'Enter':
        if (!key('Enter', 'Enter')) exec(doc, 'insertParagraph');
        return;
      case 'Tab':
        if (!key('Tab', 'Tab')) exec(doc, 'insertText', '\t');
        return;
    }
  };

  return {
    left: move('backward', 'character'),
    right: move('forward', 'character'),
    up: move('backward', 'line'),
    down: move('forward', 'line'),
    home: move('backward', 'lineboundary'),
    end: move('forward', 'lineboundary'),
    wordL: move('backward', 'word'),
    wordR: move('forward', 'word'),
    paraUp: (select = false) => {
      para(select, 'backward');
    },
    paraDown: (select = false) => {
      para(select, 'forward');
    },
    docStart: move('backward', 'documentboundary'),
    docEnd: move('forward', 'documentboundary'),
    pageUp: lines('backward', 20),
    pageDown: lines('forward', 20),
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
      if (!key('z', 'KeyZ', { mod: true })) exec(doc, 'undo');
    },
    redo: () => {
      if (!key('z', 'KeyZ', { mod: true, shift: true })) exec(doc, 'redo');
    },
    indent: () => {
      key('Tab', 'Tab');
    },
    outdent: () => {
      key('Tab', 'Tab', { shift: true });
    },
    // There's no find bar a page can open; / and ? do nothing here for now.
    find: () => undefined,
    findNext: () => undefined,
    findPrev: () => undefined,
    send,
  };
}

const BLOCK = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'DIV', 'PRE', 'BLOCKQUOTE', 'UL', 'OL', 'TABLE', 'TR', 'TD', 'TH']);

/**
 * The text of a DOM fragment as the caret sees it: one "\n" between
 * paragraphs (Selection.toString puts two between <p>s), hard <br>s as "\n",
 * a block's trailing <br> (an empty paragraph's placeholder) as nothing, and
 * non-editable widgets skipped.
 */
export function fragmentText(root: Node): string {
  const lines: string[] = [];
  let inline: string | null = null; // text outside any block, e.g. within one paragraph
  const flushInline = (): void => {
    if (inline !== null) lines.push(inline);
    inline = null;
  };
  const isBlock = (n: Node): n is Element => n instanceof Element && BLOCK.has(n.tagName);
  const textOf = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return n.nodeValue ?? '';
    if (!(n instanceof Element) || n.getAttribute('contenteditable') === 'false') return '';
    if (n.tagName === 'BR') return n.nextSibling === null ? '' : '\n';
    return [...n.childNodes].map(textOf).join('');
  };
  const walk = (n: Node): void => {
    for (const child of n.childNodes) {
      if (!isBlock(child)) {
        inline = (inline ?? '') + textOf(child);
      } else if ([...child.children].some(isBlock)) {
        flushInline();
        walk(child); // a list or quote: its blocks are the lines
        flushInline();
      } else {
        flushInline();
        lines.push(textOf(child));
      }
    }
  };
  walk(root);
  flushInline();
  return lines.join('\n');
}

export function createEditableTextReader(doc: Document): TextReader {
  return {
    selection: () => {
      const sel = doc.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      return fragmentText(sel.getRangeAt(0).cloneContents());
    },
  };
}

export function createEditableClipboard(doc: Document): Clipboard {
  const insertText = (text: string): void => {
    const el = host(doc);
    if (!el || text === '') return;
    syncSelection(doc);
    // Editors build pasted content their own way (lines become paragraphs), so
    // offer it as a paste first and type it only if nobody took it.
    const data = new DataTransfer();
    data.setData('text/plain', text);
    const ev = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    if (!ev.defaultPrevented) exec(doc, 'insertText', text);
  };
  return {
    copy: () => {
      exec(doc, 'copy');
    },
    paste: () => {
      if (exec(doc, 'paste')) return; // synchronous, so motions after it see the result
      navigator.clipboard.readText().then(insertText, () => undefined);
    },
    insertText,
  };
}
