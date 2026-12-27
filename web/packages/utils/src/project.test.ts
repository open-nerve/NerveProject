/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import type { TProjectOrderByOptions } from "@nerve/types";
import { orderProjects, projectIdentifierSanitizer, projectMatches, shouldFilterProject } from "./project";

/** A project of the caller's as nerve gives it, unless fields say otherwise. */
const projectOf = (name: string, fields: Partial<Project> = {}): Project => ({
  id: `p-${name}`,
  workspace_id: "w-acme",
  name,
  description: "",
  identifier: name.toUpperCase(),
  network: 2,
  project_lead_id: null,
  default_assignee_id: null,
  cycle_view: true,
  module_view: true,
  issue_views_view: true,
  intake_view: false,
  guest_view_all_features: false,
  archive_in: 0,
  archived_at: null,
  logo_props: {},
  timezone: "UTC",
  cover_image_asset_id: null,
  cover_builtin_id: null,
  cover_image_url: null,
  cover_image_url_expires_at: null,
  member_role: 15,
  sort_order: 1000,
  member_ids: [],
  created_at: "2026-10-01T09:00:00Z",
  updated_at: "2026-10-01T09:00:00Z",
  ...fields,
});

// A project's identifier as typed (M3 design 3.19, 7.6): upper case, of A-Z, 0-9 and ÇŞĞİÖÜ alone.

describe("projectIdentifierSanitizer", () => {
  it.each([
    { typed: "web", identifier: "WEB" },
    { typed: "We b-2", identifier: "WEB2" },
    { typed: "ç ş ğ i ö ü", identifier: "ÇŞĞIÖÜ" },
    { typed: "İzmir", identifier: "İZMIR" },
    // nothing of a path segment's "." or "..", which a check of the identifier would send in its address
    { typed: "..", identifier: "" },
    { typed: "w.e.b", identifier: "WEB" },
  ])("makes $typed $identifier", ({ typed, identifier }) => {
    expect(projectIdentifierSanitizer(typed)).toBe(identifier);
  });
});

describe("projectMatches", () => {
  const project = { name: "Storefront", identifier: "WEB" };

  it.each(["", "store", "FRONT", "web", "We"])("finds the project by %j", (query) => {
    expect(projectMatches(project, query)).toBe(true);
  });

  it.each(["docs", "web-1"])("does not find it by %j", (query) => {
    expect(projectMatches(project, query)).toBe(false);
  });
});

describe.each(["Asia/Shanghai", "UTC", "America/Los_Angeles"])(
  "shouldFilterProject, by the date a project was created on, in %s",
  (zone) => {
    // the 24th, in the afternoon; the days before it, each from its first minute to its last, are the browser's
    beforeEach(() => {
      vi.stubEnv("TZ", zone);
      vi.useFakeTimers({ now: new Date(2026, 11, 24, 17) });
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.useRealTimers();
    });
    const TIMES = ["00:00", "07:30", "16:30", "23:59"];
    /** The days of December 2026 whose projects the filter shows, each with the times it shows of it. */
    const shown = (filter: string) =>
      [22, 23, 24, 25].flatMap((day) => {
        const times = TIMES.filter((time) => {
          const [hour, minute] = time.split(":").map(Number);
          const created_at = new Date(2026, 11, day, hour, minute).toISOString();
          return shouldFilterProject(projectOf("web", { created_at }), {}, { created_at: [filter] }, new Date());
        });
        return times.length > 0 ? [[day, times.length === TIMES.length ? "all day" : times]] : [];
      });

    it.each([
      { filter: "today;custom;custom", days: [24] },
      { filter: "yesterday;custom;custom", days: [23] },
      { filter: "2026-12-24;after", days: [24, 25] },
      { filter: "2026-12-23;before", days: [22, 23] },
    ])("shows for $filter those of $days, whatever the hour", ({ filter, days }) => {
      expect(shown(filter)).toEqual(days.map((day) => [day, "all day"]));
    });
  }
);

describe("orderProjects", () => {
  // neither in the order they were created in nor in any other; beta and delta were created within one second, and
  // nerve writes no zero fraction: as texts, delta's ("...:00.5Z") comes before beta's ("...:00Z")
  const projects = [
    projectOf("delta", { sort_order: 2, created_at: "2026-10-02T09:00:00.5Z", member_ids: ["u-1", "u-2", "u-3"] }),
    projectOf("Alpha", { sort_order: 4, created_at: "2026-10-03T09:00:00Z", member_ids: ["u-1"] }),
    projectOf("charlie", { sort_order: 1, created_at: "2026-10-01T09:00:00Z", member_ids: ["u-1", "u-2"] }),
    projectOf("beta", { sort_order: 3, created_at: "2026-10-02T09:00:00Z", member_ids: [] }),
  ];

  it.each<[TProjectOrderByOptions, string[]]>([
    ["sort_order", ["charlie", "delta", "beta", "Alpha"]],
    ["name", ["Alpha", "beta", "charlie", "delta"]],
    ["-name", ["delta", "charlie", "beta", "Alpha"]],
    ["created_at", ["charlie", "beta", "delta", "Alpha"]],
    ["-created_at", ["Alpha", "delta", "beta", "charlie"]],
    ["members_length", ["beta", "Alpha", "charlie", "delta"]],
    ["-members_length", ["delta", "charlie", "Alpha", "beta"]],
  ])("orders the projects by %s", (order, names) => {
    expect(orderProjects(projects, order).map((project) => project.name)).toEqual(names);
  });

  it.each<[TProjectOrderByOptions, string[]]>([
    ["name", ["Phase 2", "phase 9", "Phase 10"]],
    ["-name", ["Phase 10", "phase 9", "Phase 2"]],
  ])("orders the numbers within the names as numbers, by %s", (order, names) => {
    const phases = [projectOf("Phase 10"), projectOf("phase 9"), projectOf("Phase 2")];
    expect(orderProjects(phases, order).map((project) => project.name)).toEqual(names);
  });
});
