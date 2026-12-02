// Runs vim on a page through an adapter: listens for real keystrokes, routes
// them to the engine by mode, shows the status badge, and reports on/off.
import type { Adapter } from './adapters/adapter';
import { VimEngine } from './engine';
import { normalizeKey } from './input';
import { StatusBox } from './ui';

export interface VimHandle {
  /** Turn vim on or off in this tab. */
  toggle(): void;
}

/**
 * Start vim for `adapter`. `onEnabledChange` is called once the editor is found
 * and vim is attached, and again whenever it's turned on or off.
 */
export function startVim(adapter: Adapter, onEnabledChange: (enabled: boolean) => void): VimHandle {
  const { surface, source } = adapter.connect();

  const toggle = (): void => {
    engine.toggle();
    onEnabledChange(engine.enabled);
  };
  const view = new StatusBox(toggle);
  const engine = new VimEngine({ ...surface, view });

  const swallow = (e: KeyboardEvent): void => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  const listening = new Set<Document>();
  const onKeyDown = (e: KeyboardEvent): void => {
    // After an extension update the old copy of this script lives on, cut off
    // from the extension. Step aside so only the new copy handles keys.
    if (!chrome.runtime.id) {
      for (const doc of listening) doc.removeEventListener('keydown', onKeyDown, true);
      listening.clear();
      return;
    }
    // Skip our own synthetic events, IME composition, and keys meant elsewhere.
    if (!e.isTrusted || e.isComposing || !engine.enabled || !source.accepts(e)) return;
    const action = normalizeKey(e, engine.mode);
    switch (action.kind) {
      case 'pass':
        return;
      case 'record':
        engine.recordInsertKey(action.key);
        return;
      case 'exit-insert':
        swallow(e);
        engine.exitInsert();
        return;
      case 'feed':
        swallow(e);
        engine.feed(action.key);
        return;
    }
  };

  let reported = false;
  const attach = (): void => {
    const docs = source.documents();
    if (docs.length === 0) return;
    for (const doc of docs) {
      if (listening.has(doc)) continue;
      listening.add(doc);
      doc.addEventListener('keydown', onKeyDown, true);
    }
    view.mount();
    if (reported) return;
    reported = true;
    engine.render();
    onEnabledChange(engine.enabled);
  };

  attach();
  setInterval(attach, 1000);
  return { toggle };
}
