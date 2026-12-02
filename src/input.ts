// Decide what a real keydown means for the engine. Pure, so it's unit-tested.
import type { Mode } from './types';

export type KeyAction =
  | { readonly kind: 'pass' } // let Docs / the browser handle it
  | { readonly kind: 'record'; readonly key: string } // insert mode: let it through, remember it for '.'
  | { readonly kind: 'exit-insert' }
  | { readonly kind: 'feed'; readonly key: string }; // swallow it and give it to the engine

export type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** Ctrl combos taken over outside insert mode; others pass through (e.g. Ctrl+C/V on Windows). */
const HANDLED_CTRL: ReadonlySet<string> = new Set(['C-r', 'C-d', 'C-u', 'C-[']);
const ARROWS: Readonly<Record<string, string | undefined>> = {
  ArrowLeft: 'h',
  ArrowDown: 'j',
  ArrowUp: 'k',
  ArrowRight: 'l',
};
const MODIFIERS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'Dead', 'Unidentified']);

const PASS: KeyAction = { kind: 'pass' };

export function normalizeKey(e: KeyLike, mode: Mode): KeyAction {
  if (MODIFIERS.has(e.key)) return PASS;
  const ctrlOnly = e.ctrlKey && !e.metaKey && !e.altKey;
  const name = ctrlOnly ? 'C-' + e.key.toLowerCase() : e.key;

  if (mode === 'insert') {
    if (name === 'Escape' || name === 'C-[') return { kind: 'exit-insert' };
    return e.ctrlKey || e.metaKey ? PASS : { kind: 'record', key: e.key };
  }

  if (e.metaKey) return PASS; // Cmd shortcuts keep working (Cmd+B, Cmd+K, ...)
  if (ctrlOnly) return HANDLED_CTRL.has(name) ? { kind: 'feed', key: name } : PASS;
  if (e.key.startsWith('Arrow')) {
    if (e.shiftKey) return PASS; // native selection
    return { kind: 'feed', key: ARROWS[e.key] ?? e.key };
  }
  return { kind: 'feed', key: name };
}
