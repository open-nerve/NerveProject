// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A change of one of the work item's sets alone is an edit (M6 P7a spec 2.6, R3), which sends what the user put in it
// and took out, never the set: a description the user did not edit stays out. A field cleared is an edit too, however empty its value: sent alone,
// never taken for nothing changed. The form, its description and the command are real; a stand-in of a field changes the
// form's value as the field does.
import { act } from "react";
import { Controller, useFormContext } from "react-hook-form";
import { expect, it } from "vitest";
import { click } from "@/lib/fake-dom";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { formUI, mountExisting, original, submit, tab, useFormFixture, writes } from "./fake-form";
import type { IssueFormValues } from "./types";

const SETS = ["label_ids", "assignee_ids", "module_ids"] as const;
/** The field of a set as it changes the form's: the user takes "had" out of it and puts "added" in. */
function SetField({ of }: { of: (typeof SETS)[number] }) {
  const { getValues, setValue } = useFormContext<IssueFormValues>();
  const picked = () => [...getValues(of).filter((id) => id !== "had"), "added"];
  return (
    <button type="button" onClick={() => setValue(of, picked(), { shouldDirty: true })}>
      pick
    </button>
  );
}

useFormFixture();

it.each(SETS)(
  "sends what the user put in %s and took out, never the set, which another has changed since",
  async (of) => {
    const held = { ...original(), [of]: ["had", "kept"] };
    formUI.extra = () => <SetField of={of} />;
    await act(async () => tab.app.issue.issues.acceptRead(held, tab.app.issue.captureRead()));
    await mountExisting("issue", held);
    await click("pick");
    await submit();
    await act(async () => until(() => writes().length === 1, "the edit"));
    expect(writes()[0]!.body).toEqual({ [`add_${of}`]: ["added"], [`remove_${of}`]: ["had"] });
    await act(async () => writes()[0]!.answer(json(200, { ...held, [of]: ["kept", "theirs", "added"] })));
  }
);

it.each([
  ["parent_id", null],
  ["start_date", null],
  ["target_date", null],
  ["cycle_id", null],
  ["assignee_ids", [], { remove_assignee_ids: ["member"] }],
  ["label_ids", [], { remove_label_ids: ["bug", "ui"] }],
  ["module_ids", [], { remove_module_ids: ["module"] }],
] as const)("sends %s cleared, and nothing else", async (field, empty, removed?) => {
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
  expect(writes()[0]!.body).toEqual(removed ?? { [field]: empty });
  await act(async () => writes()[0]!.answer(json(200, { ...held, [field]: empty })));
});
