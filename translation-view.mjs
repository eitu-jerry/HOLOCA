const preferenceKey = 'holoca-translation-enabled';
let enabled = true;
try {
  enabled = localStorage.getItem(preferenceKey) !== 'off';
} catch {
  // The current page can still switch modes when storage is unavailable.
}

export function translationEnabled() {
  return enabled;
}

export function bindTranslationToggle(onChange) {
  const controls = [...document.querySelectorAll('[data-translation-toggle]')];
  const sync = () => {
    for (const control of controls) control.checked = enabled;
  };
  sync();
  for (const control of controls) {
    control.addEventListener('change', () => {
      enabled = control.checked;
      try {
        localStorage.setItem(preferenceKey, enabled ? 'on' : 'off');
      } catch {
        // Keep the selected mode for this page.
      }
      sync();
      onChange();
    });
  }
  function restore() {
    try {
      const saved = localStorage.getItem(preferenceKey) !== 'off';
      if (enabled === saved) return;
      enabled = saved;
      sync();
      onChange();
    } catch {
      // The current mode is still usable.
    }
  }
  window.addEventListener('pageshow', restore);
  window.addEventListener('storage', (event) => {
    if (event.key === preferenceKey || event.key === null) restore();
  });
}
