export function bindCardModal(dialog) {
  const stateKey = 'holocaCardModal';
  let entry;
  let restore;
  let returning = false;
  let backdropPointer;
  let backdropReleased = false;

  function outside(event) {
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.target === dialog &&
      (event.clientX < left || event.clientX >= right ||
       event.clientY < top || event.clientY >= bottom);
  }

  dialog.addEventListener('pointerdown', (event) => {
    backdropReleased = false;
    backdropPointer = event.isPrimary && event.button === 0 && outside(event)
      ? event.pointerId : undefined;
  });
  dialog.addEventListener('pointerup', (event) => {
    backdropReleased = backdropPointer === event.pointerId && outside(event);
    backdropPointer = undefined;
  });
  dialog.addEventListener('pointercancel', () => {
    backdropPointer = undefined;
    backdropReleased = false;
  });
  dialog.addEventListener('click', (event) => {
    const dismiss = backdropReleased && outside(event);
    backdropReleased = false;
    if (!dismiss) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.close();
  });

  dialog.addEventListener('close', () => {
    if (history.state?.[stateKey] !== entry || entry === undefined) return;
    returning = true;
    history.back();
  });

  window.addEventListener('popstate', (event) => {
    returning = false;
    if (entry !== undefined && event.state?.[stateKey] === entry) {
      if (!dialog.open) restore?.();
    } else if (dialog.open) {
      dialog.close();
    }
  });

  return (show) => {
    if (returning || dialog.open) return;
    show();
    if (!dialog.open) return;
    entry = history.state?.[stateKey] ?? crypto.randomUUID();
    restore = show;
    if (history.state?.[stateKey] !== entry) {
      history.pushState({ ...history.state, [stateKey]: entry }, '');
    }
  };
}
