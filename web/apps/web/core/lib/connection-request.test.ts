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
