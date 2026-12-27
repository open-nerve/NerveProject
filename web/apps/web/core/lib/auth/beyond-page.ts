/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// What is sent as the user leaves the page, the last edits above all (useConfirmedAutosave), is to reach nerve though
// the page is gone before it is on its way: a tab closed, or a page in the background, which a phone ends without a word.
// The browser sends a request with keepalive to its end all the same.

/** What the requests with keepalive that are out may carry together: the browser fails one that goes beyond (Fetch). */
const MOST = 64 * 1024;

/** Whether the page is going away: from its pagehide on, unless the browser brings it back as it was. */
let leaving = false;
for (const event of ["pagehide", "pageshow"] as const)
  window.addEventListener(event, () => {
    leaving = event === "pagehide";
  });

const sizes = new WeakMap<Request, number>();
const sizeOf = (body: BodyInit | null | undefined): number =>
  typeof body === "string" ? new Blob([body]).size : body ? Infinity : 0;

/** A request that sendBeyondPage knows the size of, which a Request does not tell; its copies too. */
export class MeasuredRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input, init);
    sizes.set(this, sizeOf(init?.body));
  }
  override clone(): Request {
    const copy = super.clone();
    sizes.set(copy, sizes.get(this) ?? Infinity);
    return copy;
  }
}

/** What the requests with keepalive that are out carry now. */
let out = 0;

/** Sends request: a write from a page that nobody sees, or that is going away, with keepalive while there is room. */
export async function sendBeyondPage(request: Request): Promise<Response> {
  const size = sizes.get(request) ?? Infinity;
  const unseen = leaving || document.visibilityState === "hidden";
  if (!unseen || request.method === "GET" || out + size > MOST) return fetch(request);
  out += size;
  try {
    return await fetch(request, { keepalive: true });
  } finally {
    out -= size;
  }
}
