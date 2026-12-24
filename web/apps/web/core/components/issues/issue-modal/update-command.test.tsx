// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A change of the work item's modules alone is an edit (M6 P7a spec 2.6, R3), which sends the modules alone: a
// description the user did not edit, its editor's block ids added or not, stays out. A field cleared is an edit too,
// however empty its value: sent alone, never taken for nothing changed. The form, its description and the command are
// real; a stand-in of a field changes the form's value as the field does.
import { act } from "react";
import { Controller, useFormContext } from "react-hook-form";
import { beforeEach, expect, it } from "vitest";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { click, formUI, mountExisting, original, submit, tab, useFormFixture, writes } from "./fake-form";
import type { IssueFormValues } from "./types";

/** The modules' field as it changes the form's set: a pick adds the module "m-added". */
function ModulesField() {
  const { getValues, setValue } = useFormContext<IssueFormValues>();
  return (
    <button
      type="button"
      onClick={() => setValue("module_ids", [...getValues("module_ids"), "m-added"], { shouldDirty: true })}
    >
      add a module
    </button>
  );
}

useFormFixture();
beforeEach(() => {
  formUI.extra = ModulesField;
});

it("sends a module added beside a migrated description alone, as an edit with its activity", async () => {
  await mountExisting("issue");
  await click("add a module");
  await click("migrate description");
  await submit();
  await act(async () => until(() => writes().length === 1, "the edit"));
  expect(writes()[0]!.body).toEqual({ module_ids: ["m-added"] });
  await act(async () => writes()[0]!.answer(json(200, { ...original(), module_ids: ["m-added"] })));
});

it.each([
  ["parent_id", null],
  ["start_date", null],
  ["target_date", null],
  ["cycle_id", null],
  ["assignee_ids", []],
  ["label_ids", []],
  ["module_ids", []],
] as const)("sends %s cleared, and nothing else", async (field, empty) => {
  const held = {
    ...original(),
    parent_id: "parent",
    start_date: "2026-12-01",
    target_date: "2026-12-05",
    cycle_id: "cycle",
    assignee_ids: ["member"],
    label_ids: ["bug", "ui"],
    module_ids: ["module"],
  };
  await act(async () => tab.app.issue.issues.acceptRead(held, tab.app.issue.captureRead()));
  formUI.extra = () => (
    <Controller<IssueFormValues>
      name={field}
      render={({ field: { onChange } }) => (
        <button type="button" onClick={() => onChange(empty)}>
          clear
        </button>
      )}
    />
  );
  await mountExisting("issue", held);
  await click("clear");
  await submit();
  await act(async () => until(() => writes().length === 1, `the edit that clears ${field}`));
  expect(writes()[0]!.body).toEqual({ [field]: empty });
  await act(async () => writes()[0]!.answer(json(200, { ...held, [field]: empty })));
});
