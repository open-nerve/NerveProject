// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import {
  bindApproval,
  closeApproval,
  bindRequest,
  captureRequest,
  completeRequest,
  redirectTarget,
  retainRequest,
} from "./connection-request";
const { location, history } = window;

const handle = "A".repeat(43);
const consent = "/settings/connections/authorize";
const requestKey = "nerve.connection.request";
const approvalKey = "nerve.connection.approval";
const approval = "0199a2b4-0000-7000-8000-000000000005";
beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", consent + "#request=" + handle);
});

it("removes the fragment before login, survives refresh and binds to a single login", () => {
  captureRequest();
  expect(location.hash).toBe("");
  expect(bindRequest("first")).toBe(handle);
  captureRequest();
  expect(bindRequest("first")).toBe(handle);
  expect(bindRequest("second")).toBeUndefined();
  expect(bindRequest("first")).toBeUndefined();
});

it("retains an unbound request over login, and clears bound data on logout", () => {
  captureRequest();
  retainRequest(undefined);
  retainRequest("first");
  expect(bindRequest("first")).toBe(handle);
  retainRequest(undefined);
  expect(bindRequest("first")).toBeUndefined();
});

it("clears on completion, rejects stale or ambiguous requests and never falls back to an old one", () => {
  captureRequest();
  completeRequest(handle);
  expect(bindRequest("first")).toBeUndefined();
  history.replaceState(null, "", consent + "#request=" + handle);
  captureRequest();
  history.replaceState(null, "", consent + "#request=" + handle + "&request=other");
  captureRequest();
  expect(location.hash).toBe("");
  expect(bindRequest("first")).toBeUndefined();
  history.replaceState(null, "", consent + "#request=" + handle);
  captureRequest();
  vi.spyOn(Date, "now").mockReturnValueOnce(Date.now() + 300_001);
  expect(bindRequest("first")).toBeUndefined();
});

it("clears the previous request and fails closed when storage is unavailable", () => {
  captureRequest();
  const save = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new Error();
  });
  history.replaceState(null, "", consent + "#request=" + "B".repeat(43));
  captureRequest();
  expect(location.hash).toBe("");
  expect(bindRequest("first")).toBeUndefined();
  save.mockRestore();
});

it("retains only the locator, its initial deadline and the bound login, without extending either deadline", () => {
  const start = Date.now();
  const now = vi.spyOn(Date, "now").mockReturnValue(start);
  captureRequest();
  history.replaceState(null, "", "/settings/connections#approval=" + approval);
  captureRequest();
  now.mockReturnValue(start + 299_999);
  expect(bindRequest("first")).toBe(handle);
  expect(bindApproval("first")).toBe(approval);
  expect(JSON.parse(sessionStorage.getItem(requestKey)!)).toEqual({ handle, login: "first", until: start + 300_000 });
  expect(JSON.parse(sessionStorage.getItem(approvalKey)!)).toEqual({
    handle: approval,
    login: "first",
    until: start + 600_000,
  });
  expect(localStorage.getItem(requestKey)).toBeNull();
  expect(localStorage.getItem(approvalKey)).toBeNull();
  now.mockReturnValue(start + 300_000);
  expect(bindRequest("first")).toBeUndefined();
  expect(sessionStorage.getItem(requestKey)).toBeNull();
  expect(bindApproval("first")).toBe(approval);
  now.mockReturnValue(start + 600_000);
  expect(bindApproval("first")).toBeUndefined();
  expect(sessionStorage.getItem(approvalKey)).toBeNull();
  now.mockRestore();
});

it("discards unexpected stored fields and rejects malformed login or deadline values", () => {
  const until = Date.now() + 200_000;
  sessionStorage.setItem(requestKey, JSON.stringify({ handle, until, extra: "discard" }));
  expect(bindRequest("first")).toBe(handle);
  expect(JSON.parse(sessionStorage.getItem(requestKey)!)).toEqual({ handle, until, login: "first" });
  sessionStorage.setItem(requestKey, JSON.stringify({ handle, until, login: false }));
  expect(bindRequest("first")).toBeUndefined();
  sessionStorage.setItem(requestKey, JSON.stringify({ handle, until: String(until) }));
  expect(bindRequest("first")).toBeUndefined();
  expect(sessionStorage.getItem(requestKey)).toBeNull();
});

it("never takes a locator from another tab or the site when the tab blocks storage", () => {
  captureRequest();
  expect(bindApproval("first", approval)).toBe(approval);
  const storage = vi.spyOn(window, "sessionStorage", "get");
  const second: Storage = {
    length: 0,
    getItem: () => null,
    key: () => null,
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
  };
  storage.mockReturnValue(second);
  expect(bindRequest("first")).toBeUndefined();
  expect(bindApproval("first")).toBeUndefined();
  storage.mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });
  history.replaceState(null, "", consent + "#request=" + "B".repeat(43));
  captureRequest();
  expect(location.hash).toBe("");
  expect(bindRequest("first")).toBeUndefined();
  expect(bindApproval("first", approval)).toBeUndefined();
  storage.mockRestore();
  expect(bindRequest("first")).toBe(handle);
  expect(bindApproval("first")).toBe(approval);
});

it.each([
  "https://example.org/callback?code=x",
  "https://example.org:443?code=x",
  "http://127.0.0.1:9000/ready",
  "http://[::1]:3000/code",
  "http://[0:0:0:0:0:0:0:1]:3000/code",
])("permits a server-selected callback %s", (url) => {
  expect(redirectTarget(url)).toBe(url);
});
it.each([
  "javascript:alert(1)",
  "http://localhost:1234/",
  "https://bad@example.org/",
  "https://@example.org/",
  "http://127.1/",
  "https://example.org/#one",
  "//example.org",
  "http://127.example.org/",
  "http://192.0.2.1",
])("rejects a malformed callback %s", (url) => {
  expect(redirectTarget(url)).toBeUndefined();
});

it("isolates approval and consent locators through login, reload and account changes", () => {
  const id = "0199a2b4-0000-7000-8000-000000000005";
  captureRequest();
  history.replaceState(null, "", "/settings/connections#approval=" + id);
  captureRequest();
  expect(location.hash).toBe("");
  retainRequest(undefined);
  expect(bindApproval("one")).toBe(id);
  expect(bindRequest("one")).toBe(handle);
  expect(bindApproval("two")).toBeUndefined();
  expect(bindApproval("one")).toBeUndefined();
  bindApproval("two", id);
  retainRequest(undefined);
  expect(bindApproval("two")).toBeUndefined();
  bindApproval("two", id);
  closeApproval(id);
  expect(bindApproval("two")).toBeUndefined();
  bindApproval("two", id);
  history.replaceState(null, "", "/settings/connections#approval=" + id + "&approval=" + id);
  captureRequest();
  expect(bindApproval("two")).toBeUndefined();
  bindApproval("two", id);
  vi.spyOn(Date, "now").mockReturnValueOnce(Date.now() + 600_001);
  expect(bindApproval("two")).toBeUndefined();
});
