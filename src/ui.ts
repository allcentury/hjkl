// Mode indicator (bottom-left, click to enable/disable). The block caret is
// done in style.css, keyed off <html data-nvim-mode>.
import type { DisplayMode, StatusView } from './types';

const LABEL: Readonly<Record<DisplayMode, string>> = {
  normal: 'NORMAL',
  insert: 'INSERT',
  visual: 'VISUAL',
  vline: 'V-LINE',
  off: 'VIM OFF',
};

export class StatusBox implements StatusView {
  private box: HTMLDivElement | null = null;

  constructor(private readonly onToggle: () => void) {}

  mount(): void {
    if (this.box?.isConnected) return;
    const box = document.createElement('div');
    box.id = 'hjkl-status';
    box.title = 'hjkl: click to toggle vim';
    box.addEventListener('mousedown', (e) => {
      e.preventDefault(); // keep focus in the document
      this.onToggle();
    });
    document.body.appendChild(box);
    this.box = box;
  }

  render(mode: DisplayMode, pending: string): void {
    document.documentElement.dataset['nvimMode'] = mode;
    if (!this.box) return;
    this.box.dataset['mode'] = mode;
    this.box.textContent = LABEL[mode] + (pending === '' ? '' : '  ' + pending);
  }
}
