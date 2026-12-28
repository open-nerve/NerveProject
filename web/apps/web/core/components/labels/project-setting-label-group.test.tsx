// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { host, names } from "@/lib/fake-dom";
import { pageTab } from "@/store/fake-page-tab";
import { labelOf } from "@/store/project/fake-projects";
import { ProjectSettingLabelGroup } from "./project-setting-label-group";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

// A label with labels under it, on the label settings page (M3 design 2 P7, 3.16, 9.2): its row and theirs show the
// controls that change them (a grip, a menu, a deletion) to those nerve lets change the labels alone (label.update and
// the others: the project's admins, and its members who are the workspace's admins), as the page says by isEditable.
it.each([
  { who: "one who may change the labels", isEditable: true },
  { who: "any other member", isEditable: false },
])("shows $who the group and the labels under it: with their controls, $isEditable", async ({ isEditable }) => {
  vi.useFakeTimers();
  const tab = await pageTab();
  const bug = labelOf(tab.web, "Bug", 10000);
  const ui = labelOf(tab.web, "UI", 20000, { parent_id: bug.id });
  await tab.show(
    <ProjectSettingLabelGroup
      label={bug}
      labelChildren={[ui]}
      handleLabelDelete={vi.fn()}
      isUpdating={false}
      setIsUpdating={vi.fn()}
      isLastChild
      onDrop={vi.fn()}
      isEditable={isEditable}
    />
  );
  expect(host.textContent).toMatch(/Bug.*UI/);
  const changes = names("button", host).filter((name) => name.startsWith("common."));
  expect(changes).toEqual(
    isEditable ? ["common.item_options Bug", "common.item_options UI", "common.delete_item UI"] : []
  );
});
