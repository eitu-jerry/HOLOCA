export function readBrowsePage(params) {
  const page = Number(params.get('page'));
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function saveBrowseState(controls, page, defaults = {}) {
  const url = new URL(location.href);
  for (const control of controls) {
    const value = control.value.trim();
    if (value === (defaults[control.name] ?? '')) url.searchParams.delete(control.name);
    else url.searchParams.set(control.name, value);
  }
  if (page === 1) url.searchParams.delete('page');
  else url.searchParams.set('page', page);
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}
