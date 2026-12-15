// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest';
import { StatusBox } from '../src/ui';

test('the badge shows the mode and pending keys, and marks the page for the caret style', () => {
  const box = new StatusBox(() => undefined);
  box.render('normal', ''); // before mounting: only the page is marked
  expect(document.documentElement.dataset['nvimMode']).toBe('normal');
  box.mount();
  box.mount(); // idempotent
  const el = document.getElementById('hjkl-status');
  expect(document.querySelectorAll('#hjkl-status')).toHaveLength(1);
  box.render('vline', '2d');
  expect(el?.textContent).toBe('V-LINE  2d');
  expect(el?.dataset['mode']).toBe('vline');
  box.render('off', '');
  expect(el?.textContent).toBe('VIM OFF');
});

test('clicking the badge toggles without taking focus from the editor', () => {
  document.body.innerHTML = '';
  const onToggle = vi.fn();
  new StatusBox(onToggle).mount();
  const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  document.getElementById('hjkl-status')?.dispatchEvent(ev);
  expect(onToggle).toHaveBeenCalledOnce();
  expect(ev.defaultPrevented).toBe(true);
});

test('mounts again if the page removed it', () => {
  document.body.innerHTML = '';
  const box = new StatusBox(() => undefined);
  box.mount();
  document.body.innerHTML = '';
  box.mount();
  expect(document.getElementById('hjkl-status')).not.toBeNull();
});
