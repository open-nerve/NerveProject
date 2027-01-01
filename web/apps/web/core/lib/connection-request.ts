/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A tab-private five-minute locator. Neither the sign-in return path nor the application's
// session cache contains it. A browser refusing per-tab storage must start a new request.
const key = "nerve.connection.request";
type Pending = { handle: string; until: number; login?: string };
const valid = /^[A-Za-z0-9_-]{43}$/;

function stored(change: (pending: Pending | undefined) => Pending | undefined, fresh = false): string | undefined {
  try {
    const storage = sessionStorage;
    if (fresh) storage.removeItem(key);
    const raw = storage.getItem(key);
    const previous: Pending | undefined = raw ? JSON.parse(raw) : undefined;
    const pending = change(
      previous && valid.test(previous.handle) && previous.until > Date.now() ? previous : undefined
    );
    if (pending && pending !== previous) storage.setItem(key, JSON.stringify(pending));
    else if (!pending && raw) storage.removeItem(key);
    return pending?.handle;
  } catch {
    return undefined;
  }
}

export function captureRequest() {
  const { location, history } = window;
  if (location.pathname !== "/settings/connections/authorize" || !location.hash) return;
  const handle = /^#request=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1];
  history.replaceState(history.state, "", location.pathname);
  stored(() => (handle ? { handle, until: Date.now() + 300_000 } : undefined), true);
}

export function bindRequest(login: string) {
  return stored((pending) =>
    pending && (!pending.login || pending.login === login) ? { ...pending, login } : undefined
  );
}

export function completeRequest(handle: string) {
  stored((pending) => (pending?.handle === handle ? undefined : pending));
}

// An unbound locator must survive the sign-in or sign-up page. Once bound,
// even a logout in another tab must remove it before any fresh login.
export function retainRequest(login: string | undefined) {
  stored((pending) => (pending?.login && pending.login !== login ? undefined : pending));
}

// Only follow a server decision. Reject fragments, userinfo, relative and non-web schemes.
// Native callbacks may use plain HTTP only on a literal loopback address.
export function redirectTarget(raw: string) {
  try {
    const url = new URL(raw);
    if (url.username || url.password || /[#\\\s]/.test(raw) || !/^https?:\/\/[^/?#@]+(?:[/?]|$)/.test(raw))
      return undefined;
    const local = url.hostname === "[::1]" || /^http:\/\/127\.\d+\.\d+\.\d+(?::\d+)?(?:[/?]|$)/.test(raw);
    return url.protocol === "https:" || (local && url.protocol === "http:") ? raw : undefined;
  } catch {
    return undefined;
  }
}
