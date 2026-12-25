/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A stand-in for @nerve/propel/toast, for the tests of the pages that show a toast: a test file mocks that module with
// this one, vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast")), and reads in `toasts` what the page
// showed.

/** A toast as a page shows it. */
type Toast = { type: string; title: string; message?: string };

/** Every toast shown so far and not dismissed by the page, in order; a test empties it before each case. */
export const toasts: Toast[] = [];
const ids = new WeakMap<Toast, string>();
let count = 0;

export const TOAST_TYPE = { SUCCESS: "success", ERROR: "error", WARNING: "warning", LOADING: "loading" };

export function setToast(toast: Toast): string {
  const id = `toast-${++count}`;
  ids.set(toast, id);
  toasts.push(toast);
  return id;
}

const shown = (id: string) => toasts.find((toast) => ids.get(toast) === id);

export function dismissToast(id: string) {
  const toast = shown(id);
  if (toast) toasts.splice(toasts.indexOf(toast), 1);
}

export function retitleToast(id: string, title: string) {
  const toast = shown(id);
  if (toast) toast.title = title;
}
