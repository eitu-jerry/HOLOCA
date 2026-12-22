import { Selections, selectionKey } from './selections.mjs';

export let selections;
let pending = false;
let loaded = false;
let active = false;
let session;
let failure = '';

function paint(button) {
  const selected = selections?.items.includes(button.dataset.selection) ?? false;
  button.setAttribute('aria-pressed', String(selected));
  button.disabled = pending || !selections;
  button.textContent = (selected ? '★' : '☆') + (button.dataset.caption ? ' ' + button.dataset.caption : '');
  button.title = failure || button.getAttribute('aria-label');
}

function update() {
  document.querySelectorAll('[data-selection]').forEach(paint);
  const copy = document.querySelector('#copy-guest');
  if (copy) copy.disabled = pending;
  const status = document.querySelector('#selection-error');
  if (status) status.textContent = failure;
}

async function run(task, interactive = false) {
  if (pending) return;
  pending = true;
  failure = '';
  const owner = selections.api.session;
  update();
  try {
    if (!loaded) {
      await selections.refresh();
      loaded = true;
    }
    if (owner === selections.api.session && task) await task();
  } catch (error) {
    failure = error.message;
    if (interactive) window.alert(failure);
  } finally {
    pending = false;
    update();
    if (owner !== selections.api.session) reload();
  }
}

function reload() {
  loaded = false;
  if (active && !pending) run();
}

export function connectSelections(api) {
  selections = new Selections(api);
  session = api.session;
  selections.addEventListener('change', update);
  window.addEventListener('storage', event => {
    if (!api.session && (event.key === selectionKey || event.key === null)) reload();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) reload(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
  window.addEventListener('online', reload);
  if (active) reload();
}

export function sessionChanged() {
  if (session === selections.api.session) return;
  session = selections.api.session;
  selections.publish([]);
  reload();
}

export function startSelections() {
  if (active) return;
  active = true;
  if (selections) reload();
}

export function copySelections() {
  return run(() => selections.copy(), true);
}

export function selectionButton(item, label, caption = '') {
  startSelections();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary selection-toggle';
  button.dataset.selection = item;
  button.dataset.caption = caption;
  button.setAttribute('aria-label', label);
  button.onclick = () => run(() => selections.toggle(item), true);
  paint(button);
  return button;
}
