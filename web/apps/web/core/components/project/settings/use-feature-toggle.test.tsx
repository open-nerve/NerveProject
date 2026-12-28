// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import { ProjectSettingsFeatureControlItem } from "@/components/settings/project/content/feature-control-item";
import { json, problem } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { ProjectFeaturesList } from "./features-list";

// What a flip of a feature's switch sends (v0 design 7.7: a change whose body depends on what the store holds is built
// in its turn), and what the page says of it (M3 design 7.1), on the two pages that flip one: the switches and the
// stores are real, over a fake nerve.

let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab(undefined, {
    cycle_view: true,
    module_view: false,
    issue_views_view: true,
    intake_view: false,
  });
});
const switches = () => [...document.querySelectorAll<HTMLElement>('[role="switch"]')];
const flip = (name: string) => press(switches().find((each) => each.getAttribute("aria-label") === name));
const made = (fields: Partial<Project>) => json(200, { ...tab.web, ...fields });
const bodies = () =>
  tab.sent().map(([method, path, body]) => {
    expect([method, path]).toEqual(["PATCH", `/api/v0/projects/${tab.web.id}`]);
    return body;
  });

describe("the features list", () => {
  beforeEach(() => tab.show(<ProjectFeaturesList workspaceSlug="acme" projectId={tab.web.id} />));

  it("has a switch for each feature, named by it, which flips it alone", async () => {
    expect(switches().map((each) => [each.getAttribute("aria-label"), each.getAttribute("aria-checked")])).toEqual([
      ["cycles", "true"],
      ["modules", "false"],
      ["views", "true"],
      ["intake", "false"],
    ]);
    for (const name of ["cycles", "modules", "views", "intake"]) {
      // oxlint-disable-next-line no-await-in-loop -- one after the other
      await flip(name);
      // oxlint-disable-next-line no-await-in-loop -- one after the other
      await tab.answer(made({}));
    }
    expect(bodies()).toEqual([
      { cycle_view: false },
      { module_view: true },
      { issue_views_view: false },
      { intake_view: true },
    ]);
  });

  it("turns a feature from nerve's last answer, not from what the switch shows: flipped twice, it ends as it was", async () => {
    await flip("modules");
    await flip("modules");
    expect(bodies()).toEqual([{ module_view: true }]);
    await tab.answer(made({ module_view: true }));
    expect(bodies()).toEqual([{ module_view: true }, { module_view: false }]);
  });

  it("says a turn is done, and nerve's reason for refusing one", async () => {
    await flip("modules");
    await tab.answer(made({ module_view: true }));
    await flip("cycles");
    await tab.answer(problem(403, "forbidden"));
    expect(toasts).toEqual([
      { type: "success", title: "toast.success", message: "project_dialogs.feature_updated" },
      { type: "error", title: "toast.error", message: "errors.forbidden" },
    ]);
  });

  it.each([
    { settles: "is made", response: () => made({ module_view: true }) },
    { settles: "is refused", response: () => problem(403, "forbidden") },
  ])("says nothing when a turn $settles after another tab moved this one", async ({ response }) => {
    await flip("modules");
    await act(async () => switchAccount());
    await tab.answer(response());
    expect(toasts).toEqual([]);
  });
});

it("a feature's own page flips it by its switch, named by the page's title", async () => {
  await tab.show(
    <ProjectSettingsFeatureControlItem
      title="Intake"
      featureProperty="intake_view"
      projectId={tab.web.id}
      value={false}
      workspaceSlug="acme"
    />
  );
  await flip("Intake");
  expect(bodies()).toEqual([{ intake_view: true }]);
});
