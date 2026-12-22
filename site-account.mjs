import { mountAccount } from './account.mjs';
import { SyncApi } from './sync-api.mjs';
import { syncConfig } from './sync-config.mjs';

export const favorites = mountAccount({
  api: new SyncApi(syncConfig),
  button: document.getElementById('open-account'),
});
