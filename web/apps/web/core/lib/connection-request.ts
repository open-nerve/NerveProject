/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { updateTabItem } from "@nerve/hooks";

// Tab-private request locators. Neither the sign-in return path nor the application's
// session cache contains them. A browser refusing per-tab storage must start a new request.
const approvalID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Pending = { handle: string; until: number; login?: string };
const valid = /^[A-Za-z0-9_-]{43}$/;

function stored(
  change: (pending: Pending | undefined) => Pending | undefined,
  fresh = false,
  approval = false
): string | undefined {
  const key = approval ? "nerve.connection.approval" : "nerve.connection.request";
  let handle: string | undefined;
  const saved = updateTabItem(
    key,
    (raw) => {
      const previous: Pending | undefined = raw ? JSON.parse(raw) : undefined;
      const pending = change(
        previous &&
          typeof previous.handle === "string" &&
          (approval ? approvalID : valid).test(previous.handle) &&
          Number.isSafeInteger(previous.until) &&
          previous.until > Date.now() &&
          (previous.login === undefined || (typeof previous.login === "string" && previous.login.length > 0))
          ? previous
          : undefined
      );
      if (!pending) return null;
      handle = pending.handle;
      return JSON.stringify({ handle, until: pending.until, login: pending.login });
    },
    fresh
  );
  return saved ? handle : undefined;
}

export function captureRequest() {
  const { location, history } = window;
  if (location.pathname === "/settings/connections" && location.hash) {
    const id = location.hash.startsWith("#approval=") ? location.hash.slice(10) : "";
    history.replaceState(history.state, "", location.pathname);
    stored(() => (approvalID.test(id) ? { handle: id, until: Date.now() + 600_000 } : undefined), true, true);
    return;
  }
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
  const retain = (pending: Pending | undefined) => (pending?.login && pending.login !== login ? undefined : pending);
  stored(retain);
  stored(retain, false, true);
}

// Only the locator survives a page reload. Decisions and passwords are
// ephemeral. The server binds a pending operation to the first review.
export function bindApproval(login: string, id?: string) {
  return stored(
    (pending) => {
      if (id && approvalID.test(id)) return { handle: id, login, until: Date.now() + 600_000 };
      return pending && (!pending.login || pending.login === login) ? { ...pending, login } : undefined;
    },
    !!id,
    true
  );
}
export function closeApproval(id: string) {
  stored((pending) => (pending?.handle === id ? undefined : pending), false, true);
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
