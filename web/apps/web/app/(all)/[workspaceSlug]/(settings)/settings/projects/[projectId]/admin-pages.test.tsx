// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import { host } from "@/lib/fake-dom";
import { its } from "@/store/user/fake-permissions";
import AutomationsPage from "./automations/page";
import { openSettings, REFUSED, type StubRoute } from "./fake-settings-page";
import CyclesPage from "./features/cycles/page";
import IntakePage from "./features/intake/page";
import ModulesPage from "./features/modules/page";
import ViewsPage from "./features/views/page";

// Whom a project's features and automations pages show their controls (M3 design 3.4, 9.2): those nerve lets change
// the project (project.update: its admins, and its members who are the workspace's admins, its guests among them); the
// others are told they may not.

beforeEach(() => {
  vi.useFakeTimers();
});

/** A page, at its route under the project's settings: its title, and whether its one switch is on. */
type Page = { route: string; Component: StubRoute["Component"]; title: string; on: (web: Project) => boolean };
const pages: Page[] = [
  {
    route: "features/cycles",
    Component: CyclesPage,
    title: "project_settings.features.cycles.short_title",
    on: (web) => web.cycle_view,
  },
  {
    route: "features/intake",
    Component: IntakePage,
    title: "project_settings.features.intake.short_title",
    on: (web) => web.intake_view,
  },
  {
    route: "features/modules",
    Component: ModulesPage,
    title: "project_settings.features.modules.short_title",
    on: (web) => web.module_view,
  },
  {
    route: "features/views",
    Component: ViewsPage,
    title: "project_settings.features.views.short_title",
    on: (web) => web.issue_views_view,
  },
  {
    route: "automations",
    Component: AutomationsPage,
    title: "project_settings.automations.label",
    on: (web) => web.archive_in > 0,
  },
];
const switches = () => [...host.querySelectorAll('[role="switch"]')].map((each) => each.getAttribute("aria-checked"));

describe.each(pages)("the page at $route", ({ route, Component, title, on }) => {
  it.each([its.admin, its.memberAdmin, its.guestAdmin])("shows $who its control", async (caller) => {
    const { web } = await openSettings(caller, route, Component);
    expect([document.title, switches()]).toEqual([`${web.name} - ${title}`, [String(on(web))]]);
    expect(host.textContent).not.toContain(REFUSED);
  });

  it.each([its.member, its.guest])("tells $who he may not change it", async (caller) => {
    await openSettings(caller, route, Component);
    expect([document.title, switches(), host.querySelector("h1")?.textContent]).toEqual([REFUSED, [], REFUSED]);
  });
});
