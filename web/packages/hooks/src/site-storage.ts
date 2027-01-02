/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** Whether area is what the browser keeps for the site; closed to the site, it keeps nothing. */
function isKept(area: Storage | null): boolean {
  try {
    return area === window.localStorage;
  } catch {
    return false;
  }
}

/** What the browser refused to keep, for as long as the page lives. */
const unkept = new Map<string, string>();

/**
 * Update one tab's value across reloads. A fresh request discards any
 * previous value before it tries to save. Callers must stop on false.
 * No other tab or in-memory fallback may supply a missing value.
 */
export function updateTabItem(key: string, change: (current: string | null) => string | null, fresh = false): boolean {
  try {
    const storage = window.sessionStorage;
    if (fresh) storage.removeItem(key);
    const previous = storage.getItem(key);
    const next = change(previous);
    if (next !== previous) {
      if (next === null) storage.removeItem(key);
      else storage.setItem(key, next);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * What this site keeps in the browser: localStorage, which a person or a policy may close to it (reading the property
 * itself then throws) and which may be full. What the browser refuses to keep, the page keeps in its own memory, gone
 * as it is reloaded, so that every reader and writer goes on without a rule of its own.
 */
export const siteStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
  getItem(key) {
    const held = unkept.get(key);
    if (held !== undefined) return held;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
      unkept.delete(key);
    } catch {
      // The value the browser would not replace goes, not to be read as the newest by another tab.
      siteStorage.removeItem(key);
      unkept.set(key, value);
    }
  },
  removeItem(key) {
    unkept.delete(key);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // The browser keeps nothing for the site: there is nothing to remove.
    }
  },
};

/**
 * Calls listener with the key of every change another tab makes to what the browser keeps for the site (a null key: it
 * was cleared), until the function returned is called.
 */
export function onSiteStorageChange(listener: (key: string | null) => void): () => void {
  const handle = (event: StorageEvent) => {
    if (isKept(event.storageArea)) listener(event.key);
  };
  window.addEventListener("storage", handle);
  return () => window.removeEventListener("storage", handle);
}

/** Whether the browser keeps what this site stores past a reload, and shows it to the site's other tabs. */
export function keepsSiteData(): boolean {
  const probe = "nerve.probe";
  try {
    window.localStorage.setItem(probe, probe);
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}
