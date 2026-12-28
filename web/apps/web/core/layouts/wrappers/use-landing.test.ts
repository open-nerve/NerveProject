/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OnboardingSteps, Profile } from "@nerve/api-client";
import { EPageTypes } from "@/helpers/authentication.helper";
import { emptyStores, stores } from "@/hooks/store/fake-store-hooks";
import { drawnOnce } from "@/lib/fake-component";
import { fetchHanded, handed, response } from "@/lib/fake-session-swr";
import { workspaceOf } from "@/store/workspace/fake-workspaces";

// The landing of a signed-in account (M3 design 3.14) as AuthenticationWrapper is told it, with fake-session-swr.ts's
// stand-in for useSessionSWR and fake-store-hooks.ts's for the stores. Where the landing goes, of the caller's
// workspaces, is landing.test.ts.

vi.mock("@/lib/use-session-swr", () => import("@/lib/fake-session-swr"));
vi.mock("@/hooks/store/user", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-workspace", () => import("@/hooks/store/fake-store-hooks"));

const { useLanding } = await import("./use-landing");

const done: OnboardingSteps = {
  profile_complete: true,
  workspace_create: true,
  workspace_invite: true,
  workspace_join: true,
};

/** The caller's profile as nerve gives it: onboarded, and the workspace he opened last is beta, unless fields say not. */
function profileOf(fields: Partial<Profile> = {}): Profile {
  return {
    theme: "system",
    language: "en",
    start_of_the_week: 0,
    onboarding_step: done,
    is_onboarded: true,
    is_tour_completed: false,
    last_workspace_id: "id-beta",
    updated_at: "2026-10-01T09:00:00Z",
    ...fields,
  };
}
const acme = workspaceOf("acme", { created_at: "2026-09-01T09:00:00Z" });
const beta = workspaceOf("beta", { created_at: "2026-09-02T09:00:00Z" });
const { AUTHENTICATED, NON_AUTHENTICATED, ONBOARDING, PUBLIC } = EPageTypes;
/** Which workspace's page a path is, as the app's routes say (landing.test.ts reads them): /beta/projects is beta's. */
const workspaceSlugOf = (path: string) => (path === "/beta/projects" ? "beta" : undefined);
/** The cells before M8 P5 ask no workspace's page. */
const noWorkspace = () => undefined;
/** What the wrapper of a page is told of the landing. */
const landingOn = (...page: Parameters<typeof useLanding>) => drawnOnce(() => useLanding(...page));

beforeEach(() => {
  handed.length = 0;
  response.current = {};
  emptyStores();
  stores.profile = profileOf();
  stores.workspaces = [acme, beta];
});

describe("useLanding", () => {
  it("sends an onboarded account on the sign-in page where its workspaces decide, the one it opened last first", async () => {
    expect(landingOn(NON_AUTHENTICATED, undefined, noWorkspace)).toEqual({ kind: "go", to: "/beta" });
    expect(handed.map(([fetch]) => fetch)).toEqual([["WORKSPACES"]]);
    await fetchHanded();
    expect(stores.fetched).toEqual(["the workspaces"]);

    stores.profile = profileOf({ last_workspace_id: null });
    expect(landingOn(NON_AUTHENTICATED, undefined, noWorkspace)).toEqual({ kind: "go", to: "/acme" });
  });

  it("lands an onboarded account on the onboarding page the same way", () => {
    expect(landingOn(ONBOARDING, undefined, noWorkspace)).toEqual({ kind: "go", to: "/beta" });
  });

  it.each([
    {
      by: "its profile, a step left undone",
      profile: profileOf({ onboarding_step: { ...done, workspace_join: false } }),
    },
    { by: "its steps, its profile not saying so", profile: profileOf({ is_onboarded: false }) },
  ])("lands an account onboarded by $by: either is enough", ({ profile }) => {
    stores.profile = profile;
    expect(landingOn(NON_AUTHENTICATED, undefined, noWorkspace)).toEqual({ kind: "go", to: "/beta" });
  });

  it.each([
    {
      who: "an account whose profile has not come",
      pageType: NON_AUTHENTICATED,
      nextPath: undefined,
      profile: undefined,
    },
    {
      who: "an account still onboarding",
      pageType: NON_AUTHENTICATED,
      nextPath: undefined,
      profile: profileOf({ is_onboarded: false, onboarding_step: { ...done, workspace_create: false } }),
    },
    {
      who: "an account with a valid next_path",
      pageType: NON_AUTHENTICATED,
      nextPath: "/acme/projects",
      profile: profileOf(),
    },
    { who: "an account on a page that needs one", pageType: AUTHENTICATED, nextPath: undefined, profile: profileOf() },
    { who: "an account on a public page", pageType: PUBLIC, nextPath: undefined, profile: profileOf() },
  ])("leaves $who to the wrapper's other rules, and fetches nothing", ({ pageType, nextPath, profile }) => {
    stores.profile = profile;
    expect(landingOn(pageType, nextPath, noWorkspace)).toEqual({ kind: "none" });
    expect(handed.map(([fetch]) => fetch)).toEqual([null]);
  });

  it("waits for the caller's workspaces, and says when nerve cannot give them, with a retry", () => {
    stores.workspaces = undefined;
    expect(landingOn(NON_AUTHENTICATED, undefined, noWorkspace)).toEqual({ kind: "loading" });

    const mutate = vi.fn(() => Promise.resolve(undefined));
    response.current = { error: new Error("nerve cannot be reached"), mutate };
    const landing = landingOn(NON_AUTHENTICATED, undefined, noWorkspace);
    expect(landing.kind).toBe("unavailable");
    if (landing.kind === "unavailable") landing.retry();
    expect(mutate).toHaveBeenCalledOnce();
  });

  it("lands by the workspaces held when nerve cannot give them again, but for a next_path into none of them", () => {
    response.current = { error: new Error("nerve cannot be reached") };
    expect(landingOn(ONBOARDING, undefined, noWorkspace)).toEqual({ kind: "go", to: "/beta" });
    expect(landingOn(NON_AUTHENTICATED, "/beta/projects", workspaceSlugOf)).toEqual({ kind: "none" });
    stores.workspaces = [acme];
    expect(landingOn(NON_AUTHENTICATED, "/beta/projects", workspaceSlugOf).kind).toBe("unavailable");
  });

  // After a sign-in, a next_path into a workspace the account cannot enter is not followed: it lands as without one (M8
  // P5 spec §2.13, the owner's (c) of 2026-12-10). A sign-out keeps the page as next_path (M2 design 3.18), in this tab
  // or another, after a refused renewal or a deactivation, and whoever signs in next may not be a member of it.
  it("follows a next_path into a workspace once the account's workspaces have it, leaving it to the wrapper", async () => {
    expect(landingOn(NON_AUTHENTICATED, "/beta/projects", workspaceSlugOf)).toEqual({ kind: "none" });
    expect(handed.map(([fetch]) => fetch)).toEqual([["WORKSPACES"]]);
    await fetchHanded();
    expect(stores.fetched).toEqual(["the workspaces"]);
  });

  it("lands an onboarded account as without a next_path into a workspace its workspaces have not", () => {
    stores.workspaces = [acme];
    expect(landingOn(NON_AUTHENTICATED, "/beta/projects", workspaceSlugOf)).toEqual({ kind: "go", to: "/acme" });
    expect(landingOn(ONBOARDING, "/beta/projects", workspaceSlugOf)).toEqual({ kind: "go", to: "/acme" });
  });

  it("sends an account still onboarding to onboarding rather than into a workspace its workspaces have not", () => {
    stores.workspaces = [acme];
    stores.profile = profileOf({ is_onboarded: false, onboarding_step: { ...done, workspace_join: false } });
    expect(landingOn(NON_AUTHENTICATED, "/beta/projects", workspaceSlugOf)).toEqual({ kind: "go", to: "/onboarding" });
    // the onboarding page keeps such an account until it is done, as without a next_path: nothing to decide
    handed.length = 0;
    expect(landingOn(ONBOARDING, "/beta/projects", workspaceSlugOf)).toEqual({ kind: "none" });
    expect(handed.map(([fetch]) => fetch)).toEqual([null]);
  });

  it("follows a next_path of no workspace's page without fetching the workspaces", () => {
    expect(landingOn(NON_AUTHENTICATED, "/settings/profile/general", workspaceSlugOf)).toEqual({ kind: "none" });
    expect(handed.map(([fetch]) => fetch)).toEqual([null]);
  });

  it("waits for the workspaces a next_path into a workspace needs, and says when nerve cannot give them", () => {
    stores.workspaces = undefined;
    expect(landingOn(NON_AUTHENTICATED, "/beta/projects", workspaceSlugOf)).toEqual({ kind: "loading" });

    const mutate = vi.fn(() => Promise.resolve(undefined));
    response.current = { error: new Error("nerve cannot be reached"), mutate };
    const landing = landingOn(NON_AUTHENTICATED, "/beta/projects", workspaceSlugOf);
    expect(landing.kind).toBe("unavailable");
    if (landing.kind === "unavailable") landing.retry();
    expect(mutate).toHaveBeenCalledOnce();
  });
});
