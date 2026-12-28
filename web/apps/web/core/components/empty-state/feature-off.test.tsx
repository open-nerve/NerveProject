// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { FeatureOff } from "./feature-off";

// A project's cycles, modules, views or intake turned off (P5a spec 2.5, P6a spec 2.5, 2.6): the feature's own text and
// picture, and the way to the project's settings of it, which only its admins take. The caller's role is the permission
// store's own (fake-permissions.ts).

const held = vi.hoisted(() => ({ permissions: undefined as IUserPermissionStore | undefined }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => held.permissions }));

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const text = () => host.textContent ?? "";
const button = (name: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === name);

/** The settings of the feature the address names. */
const Settings = () => <p>{useParams().feature}'s settings</p>;
type Feature = ComponentProps<typeof FeatureOff>["feature"];
/** The caller of a role in acme and in web, shown web's feature turned off. */
async function shown(caller: Caller, feature: Feature) {
  const { permissions, acme, web } = await callerInWeb(caller.workspaceRole, caller.projectRole, caller.guestViewAll);
  held.permissions = permissions;
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[`/${acme.slug}/projects/${web.id}/${feature}`]}>
        <Routes>
          <Route
            path=":workspaceSlug/projects/:projectId/:feature"
            element={<FeatureOff workspaceSlug={acme.slug} projectId={web.id} feature={feature} />}
          />
          <Route path=":workspaceSlug/settings/projects/:projectId/features/:feature" element={<Settings />} />
        </Routes>
      </MemoryRouter>
    )
  );
}

it.each([
  { feature: "cycles", key: "cycle" },
  { feature: "modules", key: "module" },
  { feature: "views", key: "view" },
  { feature: "intake", key: "intake" },
] as const)(
  "says the project's $feature are turned off, by their own text and picture, and takes its admin to their settings",
  async ({ feature, key }) => {
    await shown(its.admin, feature);
    expect(text()).toContain(`disabled_project.empty_state.${key}.title`);
    expect(text()).toContain(`disabled_project.empty_state.${key}.description`);
    expect(host.querySelector("img")?.getAttribute("src")).toContain(`/disabled-feature/${feature}-`);
    const manage = button(`disabled_project.empty_state.${key}.primary_button.text`);
    expect(manage?.disabled).toBe(false);
    await act(async () => manage?.click());
    expect(text()).toBe(`${feature}'s settings`);
  }
);

it.each([
  { caller: its.admin, may: true },
  { caller: its.memberAdmin, may: true },
  { caller: its.member, may: false },
  { caller: its.guest, may: false },
  { caller: its.guestSeesAll, may: false },
])("offers $caller.who the way to the modules' settings: $may", async ({ caller, may }) => {
  await shown(caller, "modules");
  const manage = button("disabled_project.empty_state.module.primary_button.text");
  expect(manage?.disabled).toBe(!may);
  await act(async () => manage?.click());
  expect(text() === "modules's settings").toBe(may);
});
