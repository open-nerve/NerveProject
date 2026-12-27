/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { runInAction } from "mobx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TProjectFilters } from "@nerve/types";
import { projectTab } from "@/store/project/fake-projects";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";

// The projects page's filters (v0 design 7.7: what a store keeps for each workspace is keyed by the workspace's id),
// against a fake nerve. The tab's address names acme; beta is the caller's other workspace.

const acme = workspaceOf("acme");
const beta = workspaceOf("beta");

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ProjectFilterStore", () => {
  it("starts a workspace made again under a deleted one's slug from the default filters: they are kept by its id", async () => {
    const { nerve, workspaceRoot, projectRoot } = await projectTab({ workspace: acme }, { workspace: beta });
    const filters = projectRoot.projectFilter;
    filters.updateDisplayFilters("acme", { order_by: "sort_order", my_projects: true });
    filters.updateFilters("acme", { access: ["public"] });
    expect(filters.currentWorkspaceDisplayFilters).toEqual({ order_by: "sort_order", my_projects: true });
    expect(filters.currentWorkspaceFilters).toEqual({ access: ["public"] });

    // acme is deleted, and a workspace made since takes its slug: the caller's list now has it under another id
    await loadWorkspaces(nerve, workspaceRoot, [workspaceOf("acme", { id: "id-acme-2" }), beta]);
    expect(filters.currentWorkspaceDisplayFilters).toEqual({ order_by: "created_at" });
    expect(filters.currentWorkspaceFilters).toEqual({});
  });

  it("names no display filter as applied before the workspace the address has come to has any", async () => {
    const { projectRoot, router } = await projectTab({ workspace: acme }, { workspace: beta });
    const filters = projectRoot.projectFilter;
    filters.updateDisplayFilters("acme", { my_projects: true });
    expect(filters.currentWorkspaceAppliedDisplayFilters).toEqual(["my_projects"]);
    // what reads it as the address changes comes before what sets them
    const applied = runInAction(() => {
      router.setQuery({ workspaceSlug: "beta" });
      return filters.currentWorkspaceAppliedDisplayFilters;
    });
    expect([applied, filters.currentWorkspaceAppliedDisplayFilters]).toEqual([[], []]);
  });

  const [TODAY, YESTERDAY] = ["today;custom;custom", "yesterday;custom;custom"];
  const RANGE = ["2026-11-01;after", "2026-11-30;before"];
  it.each<{ picked: string; key: keyof TProjectFilters; held?: string[]; value: string | string[]; next: string[] }>([
    { picked: "a first access", key: "access", value: "0", next: ["0"] },
    { picked: "another access", key: "access", held: ["0"], value: "2", next: ["0", "2"] },
    { picked: "an access held", key: "access", held: ["0", "2"], value: "0", next: ["2"] },
    { picked: "another lead", key: "lead", held: ["u-ann"], value: "u-bob", next: ["u-ann", "u-bob"] },
    { picked: "a member held", key: "members", held: ["u-ann", "u-bob"], value: "u-ann", next: ["u-bob"] },
    { picked: "a first preset", key: "created_at", value: TODAY, next: [TODAY] },
    { picked: "another preset", key: "created_at", held: [TODAY], value: YESTERDAY, next: [YESTERDAY] },
    { picked: "the preset held", key: "created_at", held: [TODAY], value: TODAY, next: [] },
    { picked: "days of the caller's, a preset held", key: "created_at", held: [TODAY], value: RANGE, next: RANGE },
    { picked: "a preset, days of the caller's held", key: "created_at", held: RANGE, value: TODAY, next: [TODAY] },
    { picked: "the days held", key: "created_at", held: RANGE, value: RANGE, next: [] },
  ])("toggles $picked: $next, and leaves the list held as it was", async ({ key, held, value, next }) => {
    const { projectRoot } = await projectTab({ workspace: acme }, { workspace: beta });
    const filters = projectRoot.projectFilter;
    filters.updateFilters("acme", { [key]: held && [...held] });
    const before = filters.currentWorkspaceFilters?.[key];
    filters.toggleFilter("acme", key, value);
    expect(filters.currentWorkspaceFilters).toEqual({ [key]: next });
    expect(before).toEqual(held);
  });
});
