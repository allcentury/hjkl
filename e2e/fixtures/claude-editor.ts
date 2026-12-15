// A stand-in for the Claude Docs editor: Tiptap (ProseMirror) with the
// starter kit, which is what Claude Docs is built on. Served from the
// claudeusercontent.com frame origin and run in a sandboxed about:srcdoc frame.
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TextSelection } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorFixture } from './api';

// ProseMirror learns of caret moves from the browser's selectionchange event,
// which arrives late; meanwhile it may write its own, stale, selection back
// over the DOM's. The extension must tell it of each move itself. Play the
// worst case by dropping the browser's own notifications, so a missed one
// shows up in every run rather than in the occasional slow one.
document.addEventListener(
  'selectionchange',
  (e) => {
    if (e.isTrusted) e.stopImmediatePropagation();
  },
  true,
);

const element = document.getElementById('editor');
if (!element) throw new Error('fixture: no #editor');
const editor = new Editor({ element, extensions: [StarterKit], content: '<p></p>' });

/** Each textblock's text and where its content starts in the document. */
function blocks(doc: PMNode): { text: string; pos: number }[] {
  const out: { text: string; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    out.push({ text: node.textContent, pos: pos + 1 });
    return false;
  });
  return out;
}

/** Text offset (paragraphs joined by "\n") of a document position. */
function offsetOf(doc: PMNode, pos: number): number {
  let offset = 0;
  for (const b of blocks(doc)) {
    if (pos <= b.pos + b.text.length) return offset + Math.max(0, pos - b.pos);
    offset += b.text.length + 1;
  }
  return offset - 1;
}

function posOf(doc: PMNode, offset: number): number {
  let rest = offset;
  for (const b of blocks(doc)) {
    if (rest <= b.text.length) return b.pos + rest;
    rest -= b.text.length + 1;
  }
  return doc.content.size;
}

const api: EditorFixture = {
  load: (spec) => {
    const caret = spec.indexOf('|');
    const text = spec.slice(0, caret) + spec.slice(caret + 1);
    const paragraphs = text.split('\n').map((line) => (line === '' ? { type: 'paragraph' } : { type: 'paragraph', content: [{ type: 'text', text: line }] }));
    // Not undoable: undo in a test should stop at the loaded document.
    editor.chain().setMeta('addToHistory', false).setContent({ type: 'doc', content: paragraphs }).run();
    const { state } = editor;
    const pos = posOf(state.doc, caret);
    editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, pos)).setMeta('addToHistory', false));
  },
  settled: () => {
    // For 200ms after it gains focus, ProseMirror takes a caret at the very
    // start of the document for the browser's reset and puts its own back.
    const { input } = editor.view as unknown as { input: { lastFocus: number } };
    return editor.view.hasFocus() && Date.now() - input.lastFocus > 200;
  },
  // The editor's own state: what it would act on next.
  show: () => {
    const { doc, selection } = editor.state;
    const text = blocks(doc).map((b) => b.text).join('\n');
    const s = offsetOf(doc, selection.from);
    const e = offsetOf(doc, selection.to);
    if (s === e) return text.slice(0, s) + '|' + text.slice(s);
    return text.slice(0, s) + '[' + text.slice(s, e) + ']' + text.slice(e);
  },
};
window.__editor = api;
