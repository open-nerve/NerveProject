// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The app's own client: its requests go out as sendBeyondPage sends them, and those that bring no answer fail as such.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UnansweredError } from "@/lib/api-error";

vi.unmock("./api-client");
const sent = vi.fn<(request: Request, init?: RequestInit) => Promise<Response>>();
beforeEach(() => {
  sent.mockReset().mockImplementation(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", sent);
  // a browser's takes an address of the page's own origin
  vi.stubGlobal(
    "Request",
    class extends Request {
      constructor(input: string, init?: RequestInit) {
        super(new URL(input, "http://nerve.test"), init);
      }
    }
  );
});
afterEach(() => {
  window.dispatchEvent(new Event("pageshow"));
  vi.unstubAllGlobals();
});

it("sends a write with keepalive as the page goes away, and says that one brought no answer", async () => {
  const { publicClient } = await import("./api-client");
  const login = () => publicClient.POST("/api/v0/auth/login", { body: { email: "a@example.com", password: "secret" } });
  await login();
  window.dispatchEvent(new Event("pagehide"));
  await login();
  expect(sent.mock.calls.map(([, init]) => init?.keepalive)).toEqual([undefined, true]);
  sent.mockRejectedValue(new TypeError("Failed to fetch"));
  await expect(login()).rejects.toBeInstanceOf(UnansweredError);
});
