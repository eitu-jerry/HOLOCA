import { favorites } from './site-account.mjs';
import { Records, storageKey } from './records-model.mjs';

export const records = new Records(favorites.api);

export function watchRecords(onError) {
  const refresh = () => records.refresh().catch(onError);
  window.addEventListener('holoca-session', refresh);
  window.addEventListener('storage', event => {
    if (!records.owner && (event.key === storageKey || !event.key)) refresh();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  window.addEventListener('online', refresh);
  refresh();
}
