/**
 * Database for the web app (home-screen app on the iPhone).
 *
 * SQLite runs in this page (sql.js, WebAssembly) on an in-memory copy of the database, and the file is saved
 * to IndexedDB shortly after every change. Every query is a plain function call: no worker, no shared memory,
 * no busy-wait. (The earlier engine, expo-sqlite's web worker on OPFS, blocked the screen on every query and
 * can stay locked on iOS 26; see docs/specs/2026-12-14-iphone-taps.md.)
 *
 * `db` is usable once openDb() has resolved (src/data/startup.web.ts awaits it before the app renders).
 */
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs, { type Database } from 'sql.js';

import * as schema from './schema';
import { askPersistentStorage, loadDbFile, saveDbFile } from './web-store';

export const DB_NAME = 'paisa-book.db';

/** Must match the installed sql.js; scripts/build-web.mjs copies its .wasm under this name and checks. */
export const SQLJS_VERSION = '1.17.0';

type WebDb = ReturnType<typeof drizzle<typeof schema>>;

let real: WebDb | null = null;
let raw: Database | null = null;

/** Statements that change data (anything else is a read). */
const WRITE_RE = /^\s*(insert|update|delete|replace|create|drop|alter|reindex|vacuum)\b/i;

let inTx = false;
let dirty = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> = Promise.resolve();

function noteSql(text: string) {
  if (/^\s*begin\b/i.test(text)) inTx = true;
  else if (/^\s*(commit|end|rollback)\b(?!\s+to\b)/i.test(text)) {
    inTx = false;
    schedule();
  } else if (WRITE_RE.test(text)) {
    dirty = true;
    schedule();
  }
}

function schedule(delay = 150) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flushDb();
  }, delay);
}

/** Saves pending changes now (called after writes, and when the app goes to the background). */
export function flushDb(): Promise<void> {
  if (!raw || !dirty) return saving;
  if (inTx) {
    schedule(100);
    return saving;
  }
  dirty = false;
  let bytes: Uint8Array;
  try {
    bytes = raw.export();
  } catch {
    // A write transaction is still open somewhere: try again shortly.
    dirty = true;
    schedule(100);
    return saving;
  }
  saving = saving
    .then(() => saveDbFile(bytes))
    .catch(() => {
      // Keep the change in memory and try again later.
      dirty = true;
      schedule(2000);
    });
  return saving;
}

/** Opens the database (once). Loads the saved file, or starts an empty one on first run. */
let opening: Promise<void> | null = null;
export function openDb(): Promise<void> {
  if (!opening) {
    opening = (async () => {
      const SQL = await initSqlJs({ locateFile: () => `/assets/sqljs/sql-wasm-${SQLJS_VERSION}.wasm` });
      const file = await loadDbFile();
      const conn = file ? new SQL.Database(file) : new SQL.Database();
      conn.exec('PRAGMA foreign_keys = ON;');
      const prepare = conn.prepare.bind(conn);
      conn.prepare = ((text: string, params?: never) => {
        noteSql(text);
        return prepare(text, params);
      }) as Database['prepare'];
      const exec = conn.exec.bind(conn);
      conn.exec = ((text: string, params?: never) => {
        noteSql(text);
        return exec(text, params);
      }) as Database['exec'];
      const run = conn.run.bind(conn);
      conn.run = ((text: string, params?: never) => {
        noteSql(text);
        return run(text, params);
      }) as Database['run'];
      raw = conn;
      real = drizzle(conn, { schema });
      const save = () => {
        if (document.visibilityState === 'hidden') void flushDb();
      };
      document.addEventListener('visibilitychange', save);
      window.addEventListener('pagehide', () => void flushDb());
      void askPersistentStorage();
    })();
    opening.catch(() => {
      opening = null;
    });
  }
  return opening;
}

function current(): WebDb {
  if (!real) throw new Error('Database used before openDb() finished');
  return real;
}

/** Same shape as the app's Drizzle database; forwards to the real one once it is open. */
export const db = new Proxy({} as WebDb, {
  get(_target, prop) {
    const target = current();
    const value: unknown = Reflect.get(target, prop, target);
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
  },
  has(_target, prop) {
    return prop in current();
  },
});
export type Db = WebDb;
