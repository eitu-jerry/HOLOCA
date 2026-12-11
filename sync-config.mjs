// Pages replaces these public values at deploy time. Never put API secrets here.
export const syncConfig = {
  url: location.origin === 'http://127.0.0.1:8000' ? 'http://127.0.0.1:8787' : '',
  siteKey: '',
};
