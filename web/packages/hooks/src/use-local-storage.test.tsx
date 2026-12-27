// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLocalStorage } from "./use-local-storage";

declare global {
  // React's flag for a test that renders within act
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let result: ReturnType<typeof useLocalStorage<{ open: boolean }>>;
function Probe() {
  result = useLocalStorage<{ open: boolean }>("panel", { open: false });
  return null;
}
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  window.localStorage.clear();
});

it("starts from the stored JSON value and writes the new value back", async () => {
  window.localStorage.setItem("panel", JSON.stringify({ open: true }));
  await act(async () => root.render(<Probe />));
  expect(result.storedValue).toEqual({ open: true });
  await act(async () => result.setValue({ open: false }));
  expect(window.localStorage.getItem("panel")).toBe('{"open":false}');
  expect(result.storedValue).toEqual({ open: false });
  await act(async () => result.clearValue());
  expect(window.localStorage.getItem("panel")).toBeNull();
  // Its own change event reads the storage again, which now gives the initial value.
  expect(result.storedValue).toEqual({ open: false });
});

it("starts from the initial value when nothing is stored, and drops a stored value that is not JSON", async () => {
  await act(async () => root.render(<Probe />));
  expect(result.storedValue).toEqual({ open: false });
  await act(async () => root.unmount());
  window.localStorage.setItem("panel", "{broken");
  root = createRoot(host);
  await act(async () => root.render(<Probe />));
  expect(result.storedValue).toEqual({ open: false });
  expect(window.localStorage.getItem("panel")).toBeNull();
});

it("goes on, for as long as the page lives, in a browser that lets the site store nothing", async () => {
  const closed = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("Access is denied for this document.", "SecurityError");
  });
  try {
    await act(async () => root.render(<Probe />));
    expect(result.storedValue).toEqual({ open: false });
    await act(async () => result.setValue({ open: true }));
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => root.render(<Probe />));
    expect(result.storedValue).toEqual({ open: true });
    await act(async () => result.clearValue());
    expect(result.storedValue).toEqual({ open: false });
  } finally {
    closed.mockRestore();
  }
});
