// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import type { Profile, User } from "@nerve/api-client";
import { sessionIs } from "@/lib/auth/fake-tab";
import { draw, host } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { accountOf } from "@/store/member/fake-users";
import { profileOf } from "@/store/user/fake-account";
import { EPageTypes } from "@/helpers/authentication.helper";
import { AuthenticationWrapper } from "./authentication-wrapper";

// What a page that needs an account shows for each answer of the account's read, over what the session holds already:
// the wrapper is drawn with stand-ins for the stores and the reads, in the tab's session (fake-tab.ts).

const tab = vi.hoisted(() => {
  const held: { account?: User; profile?: Profile; error?: unknown; onboarded?: boolean } = {};
  return held;
});
vi.mock("@/hooks/store/user", () => ({
  useUser: () => ({ data: tab.account }),
  useUserProfile: () => ({ data: tab.profile }),
}));
vi.mock("@/hooks/use-current-user-fetch", () => ({
  useCurrentUserFetch: () => ({ error: tab.error, mutate: vi.fn() }),
}));
vi.mock("@/lib/router-now", () => ({ useRouteTable: () => [] }));
vi.mock("@/layouts/wrappers/use-landing", () => ({
  useLanding: () => ({ kind: "none" }),
  isOnboarded: () => tab.onboarded !== false,
}));

const PAGE = "<p>the page</p>";
/** Opens the page, whose address is /acme, and gives what is shown there; an address it sends the user to, in its place. */
async function shown() {
  await draw(null);
  await draw(
    <MemoryRouter initialEntries={["/acme"]}>
      <Routes>
        <Route
          path="/acme"
          element={
            <AuthenticationWrapper>
              <p>the page</p>
            </AuthenticationWrapper>
          }
        />
        <Route path="*" element={<Elsewhere />} />
      </Routes>
    </MemoryRouter>
  );
  return host.innerHTML;
}
function Elsewhere() {
  const { pathname, search } = useLocation();
  return pathname + search;
}
const noNetwork = new TypeError("Failed to fetch");
const busy = refusal(503, "server_busy");

beforeEach(() => {
  Object.assign(tab, { account: accountOf("ann"), profile: profileOf(), error: undefined, onboarded: true });
});

it.each(["/settings/connections", "/settings/connections/authorize"])(
  "keeps a session-only page %s independent of onboarding and excludes fragments from login",
  async (path) => {
    tab.onboarded = false;
    expect(await shown()).toBe("/onboarding");
    await draw(null);
    await draw(
      <MemoryRouter initialEntries={[path + "?ignored#request=test"]}>
        <Routes>
          <Route
            path={path}
            element={
              <AuthenticationWrapper pageType={EPageTypes.SESSION}>
                <p>the page</p>
              </AuthenticationWrapper>
            }
          />
          <Route path="*" element={<Elsewhere />} />
        </Routes>
      </MemoryRouter>
    );
    expect(host.innerHTML).toBe(PAGE);
    sessionIs({ status: "signed-out" });
    await draw(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path={path}
            element={
              <AuthenticationWrapper pageType={EPageTypes.SESSION}>
                <p>the page</p>
              </AuthenticationWrapper>
            }
          />
          <Route path="*" element={<Elsewhere />} />
        </Routes>
      </MemoryRouter>
    );
    expect(host.textContent).toBe("/?next_path=" + encodeURIComponent(path));
  }
);

it("shows the page once the account and its profile are there", async () => {
  expect(await shown()).toBe(PAGE);
});

it.each([
  { when: "there is no network", error: noNetwork },
  { when: "nerve is busy", error: busy },
])("keeps the page when a later read of the account fails because $when", async ({ error }) => {
  tab.error = error;
  expect(await shown()).toBe(PAGE);
});

it.each([
  { missing: "account", held: { account: undefined } },
  { missing: "profile", held: { profile: undefined } },
])("says nerve cannot be reached when the first read fails, the $missing not there", async ({ held }) => {
  Object.assign(tab, held, { error: busy });
  expect(await shown()).toContain("auth.session_unavailable.title");
});

it("takes the page away when nerve denies the account's read, and sends the user to sign in when the session ends", async () => {
  tab.error = refusal(403, "forbidden");
  expect(await shown()).toContain("auth.session_unavailable.title");
  tab.error = undefined;
  sessionIs({ status: "signed-out" });
  expect(await shown()).toBe("/?next_path=%2Facme");
});

it.each([
  ["/settings/connections", "/settings/connections"],
  ["/settings/connections/authorize", "/settings/connections/authorize"],
  ["https://example.org/settings/connections", "/onboarding"],
  ["//example.org/settings/connections", "/onboarding"],
])("allows a safe account return after sign-in or sign-up only for a local path %s", async (next, expected) => {
  tab.onboarded = false;
  await draw(
    <MemoryRouter initialEntries={["/sign-up?next_path=" + encodeURIComponent(next)]}>
      <Routes>
        <Route
          path="/sign-up"
          element={
            <AuthenticationWrapper pageType={EPageTypes.NON_AUTHENTICATED}>
              <p>signup</p>
            </AuthenticationWrapper>
          }
        />
        <Route path="*" element={<Elsewhere />} />
      </Routes>
    </MemoryRouter>
  );
  expect(host.textContent).toBe(expected);
});
