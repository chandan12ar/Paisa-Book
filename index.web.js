// Web entry (the home-screen web app on Cloudflare Pages).
// expo-sqlite runs SQLite in a web worker. Its sync API (which the app uses) only works once that worker
// has loaded, so wait for it here, ask the browser to keep this site's storage, then start the app.
import { openDatabaseAsync } from 'expo-sqlite';

import { installWebDialogs } from './src/ui/install-web-dialogs';

// Confirmations (delete, export, reset) use the browser's own dialogs on the web.
installWebDialogs();

// Keep in sync with src/data/db.ts → DB_NAME.
const DB_NAME = 'paisa-book.db';

async function prepare() {
  try {
    const warm = await openDatabaseAsync(DB_NAME);
    await warm.closeAsync();
  } catch {
    // The app shows its own start-up error if the database really can't open.
  }
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
  } catch {
    // Not offered on this browser; the home-screen app still keeps its storage.
  }
}

prepare().finally(() => {
  require('expo-router/entry');
});
