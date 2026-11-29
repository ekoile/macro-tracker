// Saves everything on the phone in IndexedDB (with a localStorage fallback).
// Nothing is ever sent over the internet.

import { isDateString, check, makeEntry, sortEntries } from './logic.js';

const DB_NAME = 'macro-tracker';
const STORE = 'kv';
const KEY = 'state';
const LS_KEY = 'macro-tracker-state';

export function defaultState() {
  return { settings: { theme: 'auto' }, entries: [], draft: null };
}

export function normalizeState(s) {
  if (!s || typeof s !== 'object') return defaultState();
  const theme = s.settings && ['auto', 'light', 'dark'].includes(s.settings.theme) ? s.settings.theme : 'auto';
  const entries = [];
  for (const e of Array.isArray(s.entries) ? s.entries : []) {
    if (!e || !isDateString(e.date)) continue;
    const c = check(String(e.total), String(e.lbm));
    if (c.ok) entries.push(makeEntry(e.date, c.total, c.lbm, e.id));
  }
  const draft = s.draft && typeof s.draft === 'object'
    ? { total: String(s.draft.total ?? ''), lbm: String(s.draft.lbm ?? '') }
    : null;
  return { settings: { theme }, entries: sortEntries(entries), draft };
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise;
function db() {
  dbPromise ||= openDb();
  return dbPromise;
}

export async function loadState() {
  try {
    const d = await db();
    const value = await new Promise((resolve, reject) => {
      const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (value) return normalizeState(value);
  } catch (e) {
    console.error('load failed', e);
  }
  // Fall back to the localStorage copy if IndexedDB is empty or unavailable.
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch {}
  return defaultState();
}

export async function saveState(state) {
  const plain = JSON.parse(JSON.stringify(state));
  try { localStorage.setItem(LS_KEY, JSON.stringify(plain)); } catch {}
  try {
    const d = await db();
    await new Promise((resolve, reject) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(plain, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.error('IndexedDB save failed; the localStorage copy is kept', e);
  }
}

// Ask the browser not to clear our data when the phone is low on space.
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch {}
  return false;
}
