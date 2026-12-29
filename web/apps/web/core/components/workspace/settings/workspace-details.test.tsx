// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceUpdate } from "@nerve/api-client";
import { json, problem } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { all, button, host, pick, press, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { WorkspaceDetails } from "./workspace-details";

// What the workspace's general page sends, and what it shows of nerve's answer (M3 design 7.1, 7.5; P8a review P12): an
// admin edits its form, whose fields, lists and stores are real, and presses its update; nerve answers when the test
// says. Its name's own rules are workspace-name.test.tsx's.

vi.mock("@/services/timezone.service", () => ({
  TimezoneService: class {
    list = async () => [
      { value: "Asia/Shanghai", label: "Shanghai", utc_offset: "UTC+08:00", gmt_offset: "GMT+08:00" },
    ];
  },
}));

let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab({ workspaceRole: 20, projectRole: 20 });
  await tab.show(<WorkspaceDetails />);
  tab.nerve.calls.length = 0;
});

const UPDATE = "workspace_settings.settings.general.update_workspace";
const NONE_YET = "workspace_settings.settings.general.errors.company_size.select_a_range";
const SIZE = "workspace_creation.form.organization_size.sizes.11_50";
const nameField = () => host.querySelector<HTMLInputElement>("#workspace-name")!;
const rename = (name: string) => {
  nameField().focus();
  return type(nameField(), name);
};
/** Picks, in the list whose button says shown, the option that says named. */
async function choose(shown: string, named: string) {
  await press(all("button").find((one) => one.textContent?.includes(shown)));
  await pick(all("option").find((option) => option.textContent?.includes(named)));
}
const sent = (change: WorkspaceUpdate) => ["PATCH", "/api/v0/workspaces/acme", change];
const answered = (change: WorkspaceUpdate) => json(200, { ...tab.acme, ...change });
const SAID = [{ type: "success", title: "toast.success", message: "workspace_settings.settings.general.updated" }];

describe("WorkspaceDetails", () => {
  it("sends the fields its form edits, the size as nerve names it, and says the workspace is updated", async () => {
    const change = { name: "Acme Corp", organization_size: "11-50", timezone: "Asia/Shanghai" } as const;
    await rename(change.name);
    await choose(NONE_YET, SIZE);
    await choose(tab.acme.timezone, change.timezone);
    const update = button(UPDATE);
    await press(update);
    expect(update.getAttribute("aria-disabled")).toBe("true");
    await press(update);
    expect([tab.sent(), toasts]).toEqual([[sent(change)], []]);
    await tab.answer(answered(change));
    expect(toasts).toEqual(SAID);
  });

  it("sends the field changed alone, nothing while none is, and then shows it as nerve has it", async () => {
    expect(button(UPDATE).disabled).toBe(true);
    await rename("Acme Corp");
    await rename(tab.acme.name);
    expect(button(UPDATE).disabled).toBe(true);
    await rename("Acme Corp ");
    await press(UPDATE);
    expect(tab.sent()).toEqual([sent({ name: "Acme Corp " })]);
    await tab.answer(answered({ name: "Acme Corp" }));
    expect(nameField().value).toBe("Acme Corp");
    expect(button(UPDATE).disabled).toBe(true);
    expect(document.activeElement).toBe(nameField());
  });

  it("says nothing of an update whose answer comes to another role than it was sent by", async () => {
    await rename("Acme Corp");
    await press(UPDATE);
    const update = tab.nerve.calls[0]!;
    await act(async () => loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.acme, role: 15 }]));
    await act(async () => update.answer(answered({ name: "Acme Corp" })));
    expect(toasts).toEqual([]);
  });

  it("shows nerve's reason when it refuses, what was written kept", async () => {
    await rename("Acme Corp");
    await press(UPDATE);
    await tab.answer(problem(403, "forbidden"));
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
    expect(nameField().value).toBe("Acme Corp");
    expect(button(UPDATE).disabled).toBe(false);
  });

  it.each([
    { settles: "is answered", response: () => answered({ name: "Acme Corp" }) },
    { settles: "is refused", response: () => problem(403, "forbidden") },
  ])("says nothing when the update $settles after another tab moved this one to another account", async (late) => {
    await rename("Acme Corp");
    await press(UPDATE);
    await act(async () => switchAccount());
    await tab.answer(late.response());
    expect(toasts).toEqual([]);
  });
});
