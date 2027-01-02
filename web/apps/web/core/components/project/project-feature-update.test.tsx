// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { find, host, press } from "@/lib/fake-dom";
import { pageTab } from "@/store/fake-page-tab";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { ProjectFeatureUpdate } from "./project-feature-update";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

it("shows and changes the newly created project's switches while another project is open", async () => {
  vi.useFakeTimers();
  const tab = await pageTab(undefined, { cycle_view: false });
  const created = projectOf("NEW", tab.acme.id, { name: "New project", cycle_view: true });
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.acme, [tab.web, created]);
  const show = (projectId: string) =>
    tab.show(<ProjectFeatureUpdate workspaceSlug="acme" projectId={projectId} onClose={vi.fn()} />);
  const cycles = () => host.querySelector<HTMLElement>("[role=switch][aria-label=cycles]")!;
  await show(tab.web.id);
  expect(cycles().getAttribute("aria-checked")).toBe("false");
  await show(created.id);
  expect(host.textContent).toContain(created.name);
  expect(cycles().getAttribute("aria-checked")).toBe("true");
  await press(cycles());
  expect(tab.sent().filter(([method]) => method === "PATCH")).toEqual([
    ["PATCH", `/api/v0/projects/${created.id}`, { cycle_view: false }],
  ]);
});

it("the features step of a project's creation says it is created in one sentence, its name and logo within it, and closes or opens it", async () => {
  // One key with the project in it, so that each language orders the sentence as it does (M3 closeout, A14).
  vi.useFakeTimers();
  const tab = await pageTab(undefined, { logo_props: { in_use: "emoji", emoji: { value: "128640" } } });
  const onClose = vi.fn();
  await tab.show(<ProjectFeatureUpdate workspaceSlug="acme" projectId={tab.web.id} onClose={onClose} />);
  const sentence = [...host.querySelectorAll("p")].find((p) =>
    p.textContent?.startsWith("project_dialogs.project_created")
  );
  expect(sentence?.textContent).toBe(`project_dialogs.project_created 🚀${tab.web.name}`);
  await press("close");
  expect([onClose.mock.calls.length, tab.address()]).toEqual([1, `/acme/${tab.web.id}`]);
  await press(find("link", "open_project"));
  expect([onClose.mock.calls.length, tab.address()]).toEqual([2, `/acme/projects/${tab.web.id}/issues`]);
});
