/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import { projectIdentifierSanitizer, shouldFilterProject } from "./project";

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
          return shouldFilterProject(projectOf("web", { created_at }), {}, { created_at: [filter] });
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
