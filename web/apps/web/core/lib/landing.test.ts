/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { RouteObject } from "react-router";
import { describe, expect, it } from "vitest";
import type { RouteConfigEntry } from "@react-router/dev/routes";
import routes from "@/app/routes";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { followedNextPath, landingPath, workspaceSlugIn } from "./landing";

/** A workspace of the caller's, created at that moment. */
const workspace = (slug: string, created_at: string) => workspaceOf(slug, { created_at, updated_at: created_at });

// nerve's order: by name, then id
const acme = workspace("acme", "2026-10-02T09:00:00Z");
const beta = workspace("beta", "2026-10-01T09:00:00Z");
const gamma = workspace("gamma", "2026-10-03T09:00:00Z");

describe("landingPath", () => {
  it("goes to the workspace opened last, while it is still one of the caller's", () => {
    expect(landingPath([acme, beta, gamma], gamma.id)).toBe("/gamma");
  });

  it("goes to the workspace created first when the last one is not listed, or there is none", () => {
    // left, removed or deleted since: the hint is not checked to exist (3.14)
    expect(landingPath([acme, beta, gamma], "id-gone")).toBe("/beta");
    expect(landingPath([acme, beta, gamma], null)).toBe("/beta");
    expect(landingPath([gamma, acme], null)).toBe("/acme");
  });

  it("goes to the page that creates a workspace when the caller has none", () => {
    expect(landingPath([], null)).toBe("/create-workspace");
    expect(landingPath([], beta.id)).toBe("/create-workspace");
  });

  it("takes, of the workspaces created first at the same moment, the first in nerve's order", () => {
    const delta = workspace("delta", beta.created_at);
    expect(landingPath([beta, delta], null)).toBe("/beta");
    expect(landingPath([delta, beta], null)).toBe("/delta");
  });

  it("compares the moments, not their text", () => {
    // nerve leaves a fraction's trailing zeros out of a moment (Go's RFC 3339): 09:00:00Z is before 09:00:00.5Z,
    // though its text sorts after
    const whole = workspace("whole", "2026-10-01T09:00:00Z");
    const half = workspace("half", "2026-10-01T09:00:00.5Z");
    expect(landingPath([half, whole], null)).toBe("/whole");
  });
});

// The app's routes as the data router matches a path against them, as app/routes/navigation.test.ts reads them.
const table = (entries: RouteConfigEntry[]): RouteObject[] =>
  entries.map((entry) =>
    entry.index ? { index: true } : { path: entry.path, children: entry.children && table(entry.children) }
  );
/** Which workspace's page a path is, by the app's routes. */
const workspaceSlugOf = (path: string) => workspaceSlugIn(table(routes))(path);

// After a sign-in, the sign-in, sign-up and onboarding pages follow a next_path into a workspace only while the new
// account is one of its members (M8 P5 spec §2.13, the owner's (c) of 2026-12-10): a sign-out keeps its page as
// next_path, and whoever signs in next may not be.
describe("followedNextPath", () => {
  it("follows a workspace's page while the workspace is one of the account's", () => {
    for (const path of ["/beta", "/beta/projects/p/issues?layout=list#top", "/beta/settings/members", "/beta/drafts"])
      expect(followedNextPath(path, workspaceSlugOf, [acme, beta])).toBe(path);
  });

  it("does not follow a workspace's page when the workspace is not one of the account's", () => {
    for (const path of ["/gamma", "/gamma/projects/p/issues", "/gamma/settings/members", "/gamma/notifications"])
      expect(followedNextPath(path, workspaceSlugOf, [acme, beta])).toBeUndefined();
  });

  it("follows a page of no workspace, whatever the account's workspaces", () => {
    // the routes tell them from a workspace's page: settings/profile/:profileTabId, not :workspaceSlug/profile/:userId
    for (const path of [
      "/settings/profile/general",
      "/settings/connections",
      "/settings/connections/authorize",
      "/create-workspace",
      "/onboarding",
      "/workspace-invitations?invitation_id=i&token=t",
      "/api-docs",
    ])
      expect(followedNextPath(path, workspaceSlugOf, [])).toBe(path);
  });

  it("looks the workspace up as the workspace's shell does, by its slug as written", () => {
    expect(followedNextPath("/BETA/projects", workspaceSlugOf, [acme, beta])).toBeUndefined();
  });
});
