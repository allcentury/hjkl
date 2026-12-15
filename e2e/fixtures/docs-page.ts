// A stand-in for a Google Docs page, served at docs.google.com in the
// interaction tests. Like Docs, it takes keystrokes in a hidden contenteditable
// inside `iframe.docs-texteventtarget-iframe`, answers Docs' own shortcuts
// (per platform, keyCode included), and fills synthetic copy events with the
// selected text. The document itself is FakeDocs, the same model the unit
// tests use, drawn into <pre id="view"> so a headed run shows what happens.
import type { EditorBehavior } from '../../src/types';
import { FakeDocs } from '../../test/fake-docs';
import type { DocsFixture } from './api';

const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
const platform = /mac/iu.test(nav.userAgentData?.platform ?? nav.userAgent) ? 'mac' : 'win';
const behavior: EditorBehavior =
  platform === 'mac'
    ? { wordStyle: 'end', paraStyle: 'end', linePaste: 'insert' }
    : { wordStyle: 'start', paraStyle: 'start', linePaste: 'insert' };

const KEY_CODES: Readonly<Record<string, number>> = {
  Backspace: 8, Tab: 9, Enter: 13, PageUp: 33, PageDown: 34, End: 35, Home: 36,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46,
  '[': 219, ']': 221, f: 70, g: 71, z: 90,
};

let doc = new FakeDocs('|', behavior);
const typed: string[] = [];
const leaked: string[] = [];
const unknown: string[] = [];

const iframe = document.querySelector<HTMLIFrameElement>('iframe.docs-texteventtarget-iframe');
const inputDoc = iframe?.contentDocument;
if (!inputDoc) throw new Error('fixture: no input iframe');
inputDoc.body.innerHTML = '<div contenteditable="true" role="textbox" aria-label="Document content"></div>';
const view = document.getElementById('view');

function render(): void {
  if (view) view.textContent = doc.show();
}

/** "Alt+Shift+ArrowRight" */
function describe(e: KeyboardEvent): string {
  const mods = [e.metaKey && 'Meta', e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  return [...mods, e.key].join('+');
}

/** Run a synthetic shortcut the way Docs would on this platform. False if it isn't one. */
function shortcut(e: KeyboardEvent): boolean {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- Docs reads keyCode, so the extension must set it
  if (KEY_CODES[e.key] !== e.keyCode) return false;
  const shift = e.shiftKey;
  const mac = platform === 'mac';
  const jump = mac ? e.altKey && !e.ctrlKey && !e.metaKey : e.ctrlKey && !e.altKey && !e.metaKey;
  const mod = mac ? e.metaKey && !e.ctrlKey && !e.altKey : e.ctrlKey && !e.altKey && !e.metaKey;
  const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
  const k = e.key;
  if (plain) {
    switch (k) {
      case 'ArrowLeft': doc.left(shift); return true;
      case 'ArrowRight': doc.right(shift); return true;
      case 'ArrowUp': doc.up(shift); return true;
      case 'ArrowDown': doc.down(shift); return true;
      case 'Home': doc.home(shift); return true;
      case 'End': doc.end(shift); return true;
      case 'PageUp': doc.pageUp(shift); return true;
      case 'PageDown': doc.pageDown(shift); return true;
      case 'Backspace': if (!shift) doc.backspace(); return !shift;
      case 'Delete': if (!shift) doc.del(); return !shift;
      case 'Enter': if (!shift) doc.enter(); return !shift;
      case 'Tab': if (!shift) doc.insertText('\t'); return !shift;
      default: return false;
    }
  }
  if (jump) {
    switch (k) {
      case 'ArrowLeft': doc.wordL(shift); return true;
      case 'ArrowRight': doc.wordR(shift); return true;
      case 'ArrowUp': doc.paraUp(shift); return true;
      case 'ArrowDown': doc.paraDown(shift); return true;
    }
  }
  // Start and end of the document: Cmd+Up/Down on a Mac, Ctrl+Home/End elsewhere.
  if (mac && mod && (k === 'ArrowUp' || k === 'ArrowDown')) {
    if (k === 'ArrowUp') doc.docStart(shift);
    else doc.docEnd(shift);
    return true;
  }
  if (!mac && mod && (k === 'Home' || k === 'End')) {
    if (k === 'Home') doc.docStart(shift);
    else doc.docEnd(shift);
    return true;
  }
  if (mod) {
    switch (`${shift ? 'S-' : ''}${k}`) {
      case 'z': doc.undo(); return true;
      case 'S-z': doc.redo(); return true;
      case ']': doc.indent(); return true;
      case '[': doc.outdent(); return true;
      case 'f': doc.find(); return true;
      case 'g': doc.findNext(); return true;
      case 'S-g': doc.findPrev(); return true;
    }
  }
  return false;
}

/** A real keystroke that got past vim: type it, as Docs would. */
function typeKey(e: KeyboardEvent): void {
  typed.push(describe(e));
  // The extension marks the page with vim's mode; outside insert mode, a key
  // that reaches the editor is one vim failed to swallow.
  const mode = document.documentElement.dataset['nvimMode'];
  if (mode !== 'insert' && mode !== 'off') leaked.push(`${mode ?? 'no vim'}: ${describe(e)}`);
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.length === 1) doc.insertText(e.key);
  else if (e.key === 'Enter') doc.enter();
  else if (e.key === 'Backspace') doc.backspace();
  else if (e.key === 'ArrowLeft') doc.left(e.shiftKey);
  else if (e.key === 'ArrowRight') doc.right(e.shiftKey);
  else if (e.key === 'ArrowUp') doc.up(e.shiftKey);
  else if (e.key === 'ArrowDown') doc.down(e.shiftKey);
}

// Bubble phase, like an editor's own handlers: vim's capture-phase listener
// on this document runs first and swallows the keys it handles.
inputDoc.addEventListener('keydown', (e) => {
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
  e.preventDefault(); // the model is the document, not the contenteditable
  if (!e.isTrusted) {
    if (!shortcut(e)) unknown.push(describe(e));
  } else {
    typeKey(e);
  }
  render();
});

// Docs fills copy events with the selection; synthetic ones too, which is how
// hjkl reads text without touching the clipboard.
inputDoc.addEventListener('copy', (e) => {
  e.clipboardData?.setData('text/plain', doc.selection());
  e.preventDefault();
});

inputDoc.addEventListener('paste', (e) => {
  doc.insertText(e.clipboardData?.getData('text/plain') ?? '');
  e.preventDefault();
  render();
});

const api: DocsFixture = {
  platform,
  load: (spec) => {
    doc = new FakeDocs(spec, behavior);
    typed.length = 0;
    leaked.length = 0;
    unknown.length = 0;
    render();
  },
  show: () => doc.show(),
  typed,
  leaked,
  unknown,
  get events() {
    return doc.events;
  },
};
window.__docs = api;
render();
