/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A stand-in for @nerve/propel/toast in every test (fake-environment.ts), which reads in `toasts` what the page said.
// fake-toast.test.tsx holds it against the real one: they differ in one thing, that this one keeps what is said again
// at once, which the real one shows once.

/** A toast as a page shows it. */
type Toast = { type: string; title: string; message?: string };

/** Every toast shown so far and not dismissed by the page, in order: none as a test starts. */
export const toasts: Toast[] = [];
const ids = new WeakMap<Toast, string>();
let count = 0;

export const TOAST_TYPE = {
  SUCCESS: "success",
  ERROR: "error",
  INFO: "info",
  WARNING: "warning",
  LOADING: "loading",
  LOADING_TOAST: "loading-toast",
};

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
