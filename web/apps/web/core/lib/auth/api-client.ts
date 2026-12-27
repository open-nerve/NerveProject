/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createClient } from "@nerve/api-client";
import type { ApiClient } from "@nerve/api-client";
import { keepsSiteData, onSiteStorageChange, siteStorage } from "@nerve/hooks";
import { answerOf } from "@/lib/api-error";
import { authMiddleware } from "./auth-middleware";
import { leaseLock, webLock } from "./refresh-lock";
import type { RefreshLock } from "./refresh-lock";
import { AUTH_KEY, TokenManager } from "./token-manager";

// The web app's clients of nerve's API and its token manager (M2 design 7.1). The clients send to the
// page's own origin, where nerve serves both the app and the API.

/** Whether the page is going away: from its pagehide on, unless the browser brings it back as it was. */
let leaving = false;
for (const event of ["pagehide", "pageshow"] as const)
  window.addEventListener(event, () => {
    leaving = event === "pagehide";
  });

/**
 * A client whose requests that bring no answer fail as such (UnansweredError). One sent as the page goes away, the last
 * edits (useConfirmedAutosave), is sent only with keepalive, which outlives the page and takes no more than 64 KiB.
 */
const newClient = () =>
  createClient({ fetch: (request) => answerOf(leaving ? fetch(request, { keepalive: true }) : fetch(request)) });

/** The client of the operations that need no token: the instance, sign-in and sign-up, and the token manager's own. */
export const publicClient = newClient();

/** n random bytes as hexadecimal, from crypto.getRandomValues, which pages on plain HTTP have too. */
function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * navigator.locks where the page has it (HTTPS, localhost); else, as on plain HTTP at a LAN address, the
 * lease in localStorage. A browser that keeps nothing for the site refuses it the locks too: the session is then this
 * page's alone, and the lease, in its memory, puts its own tasks in turn.
 */
function refreshLock(): RefreshLock {
  if ("locks" in navigator && keepsSiteData()) return webLock(navigator.locks);
  return leaseLock({ storage: siteStorage, onStorage: onSiteStorageChange, now: Date.now, tabId: randomHex(16) });
}

export const tokenManager = new TokenManager({
  storage: siteStorage,
  lock: refreshLock(),
  client: publicClient,
  now: Date.now,
  randomHex,
});

// Another tab signed in, signed out or refreshed: the token manager reads the record there now.
onSiteStorageChange((key) => {
  if (key === AUTH_KEY || key === null) tokenManager.handleStorageChange();
});

// The session is decided once, as the app loads: before the stores exist, so they start with it.
void tokenManager.start();

/**
 * The client of every other operation for the stores of the session loginId (undefined: none): the access
 * token on each request, a 401 renewed once, and nothing sent once the tab is in another session.
 */
export function apiFor(loginId: string | undefined): ApiClient {
  const api = newClient();
  api.use(authMiddleware(tokenManager, loginId));
  return api;
}
