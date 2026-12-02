// Settings page: add and remove the sites the extension loads on.
import { BUILT_IN_SITES, loadSettings, originOf, saveSettings, toMatchPattern } from './settings';

function el<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`missing #${id}`);
  return found;
}

const list = el('sites', HTMLUListElement);
const form = el('add', HTMLFormElement);
const input = el('pattern', HTMLInputElement);
const error = el('error', HTMLParagraphElement);

async function render(): Promise<void> {
  const { sites } = await loadSettings();
  list.replaceChildren();
  for (const pattern of BUILT_IN_SITES) {
    const li = document.createElement('li');
    const code = document.createElement('code');
    code.textContent = pattern;
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = 'built in';
    li.append(code, tag);
    list.append(li);
  }
  for (const pattern of sites.filter((s) => !BUILT_IN_SITES.includes(s))) {
    const li = document.createElement('li');
    const code = document.createElement('code');
    code.textContent = pattern;
    li.append(code);
    const granted = await chrome.permissions.contains({ origins: [originOf(pattern)] });
    if (!granted) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = 'no permission';
      li.append(tag);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      void removeSite(pattern);
    });
    li.append(remove);
    list.append(li);
  }
}

async function addSite(raw: string): Promise<void> {
  error.textContent = '';
  const pattern = toMatchPattern(raw);
  if (!pattern) {
    error.textContent = `"${raw}" isn't a site address or match pattern.`;
    return;
  }
  // Ask before any other await: Chrome only shows the prompt while handling the click.
  const granted = await chrome.permissions.request({ origins: [originOf(pattern)] });
  if (!granted) {
    error.textContent = 'Chrome permission was declined, so the site was not added.';
    return;
  }
  const { sites } = await loadSettings();
  if (!sites.includes(pattern)) await saveSettings({ sites: [...sites, pattern] });
  input.value = '';
}

async function removeSite(pattern: string): Promise<void> {
  const { sites } = await loadSettings();
  const rest = sites.filter((s) => s !== pattern);
  await saveSettings({ sites: rest });
  // Give the permission back unless another site still needs the same origin.
  const origin = originOf(pattern);
  const stillNeeded = rest.some((s) => originOf(s) === origin);
  const required = BUILT_IN_SITES.some((p) => originOf(p) === origin); // granted at install
  if (!stillNeeded && !required) await chrome.permissions.remove({ origins: [origin] });
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  void addSite(input.value);
});

chrome.storage.onChanged.addListener(() => {
  void render();
});
void render();
