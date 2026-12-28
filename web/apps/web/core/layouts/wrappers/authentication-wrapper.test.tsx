/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import type { Profile, User } from "@nerve/api-client";
import { emptyShown } from "@/lib/fake-controls";
import { refusal } from "@/lib/fake-refusal";
import { accountOf } from "@/store/member/fake-users";
import { profileOf } from "@/store/user/fake-account";
import { AuthenticationWrapper } from "./authentication-wrapper";

// What a page that needs an account shows for each answer of the account's read, over what the session holds already:
// the wrapper renders on the server, with stand-ins for the session, the stores and the reads.

const tab = vi.hoisted(() => {
  const held: { status: string; account?: User; profile?: Profile; error?: unknown } = { status: "signed-in" };
  return held;
});
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: tab.status, loginId: "one" }) }));
vi.mock("@/hooks/store/user", () => ({
  useUser: () => ({ data: tab.account }),
  useUserProfile: () => ({ data: tab.profile }),
}));
vi.mock("@/hooks/use-current-user-fetch", () => ({
  useCurrentUserFetch: () => ({ error: tab.error, mutate: vi.fn() }),
}));
vi.mock("@/lib/router-now", () => ({ useRouteTable: () => [] }));
vi.mock("@/layouts/wrappers/use-landing", () => ({ useLanding: () => ({ kind: "none" }), isOnboarded: () => true }));
vi.mock("@nerve/propel/button", () => import("@/lib/fake-controls"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

const PAGE = "<p>the page</p>";
const render = () =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AuthenticationWrapper>
        <p>the page</p>
      </AuthenticationWrapper>
    </MemoryRouter>
  );
const noNetwork = new TypeError("Failed to fetch");
const busy = refusal(503, "server_busy");

beforeEach(() => {
  emptyShown();
  Object.assign(tab, { status: "signed-in", account: accountOf("ann"), profile: profileOf(), error: undefined });
});

it("shows the page once the account and its profile are there", () => {
  expect(render()).toBe(PAGE);
});

it.each([
  { when: "there is no network", error: noNetwork },
  { when: "nerve is busy", error: busy },
])("keeps the page when a later read of the account fails because $when", ({ error }) => {
  tab.error = error;
  expect(render()).toBe(PAGE);
});

it.each([
  { missing: "account", held: { account: undefined } },
  { missing: "profile", held: { profile: undefined } },
])("says nerve cannot be reached when the first read fails, the $missing not there", ({ held }) => {
  Object.assign(tab, held, { error: busy });
  expect(render()).toContain("auth.session_unavailable.title");
});

it("takes the page away when nerve denies the account's read, and when the session ends", () => {
  tab.error = refusal(403, "forbidden");
  expect(render()).toContain("auth.session_unavailable.title");
  Object.assign(tab, { status: "signed-out", error: undefined });
  expect(render()).toBe("");
});
