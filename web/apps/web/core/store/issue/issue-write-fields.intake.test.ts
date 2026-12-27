/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import type { IssueChange } from "@nerve/types";
import { ApiError } from "@/lib/api-error";
import { errorMessageKey } from "@/lib/error-messages";
import { changeBody, intakeUpdateBody } from "./issue-write-fields";

// The content change of a work item in its project's intake (P5a spec 2.2, the contract's trap C9): nerve takes few
// fields of one (IntakeIssueUpdate, additionalProperties false), so any other field a caller gives fails the change
// before anything is sent, refused as nerve refuses a change of a work item in triage (issue.in_triage), in the same
// sentence (P7b spec 2.4, R4); the fields come from a change's request (changeBody).

/** What intakeUpdateBody throws for body, or nothing. */
function refusalOf(body: IssueChange): unknown {
  try {
    intakeUpdateBody(changeBody(body));
  } catch (error) {
    return error;
  }
  return undefined;
}

it("sends the fields of an intake's change, its sets by what is put in and taken out", () => {
  const fields = { name: "Renamed", description_html: "<p>new</p>", priority: "high", target_date: null } as const;
  const body = intakeUpdateBody(
    changeBody({ ...fields, assignees: { add: ["u-ann"] }, labels: { remove: ["l-old"] } })
  );
  expect(JSON.parse(JSON.stringify(body))).toEqual({
    ...fields,
    add_assignee_ids: ["u-ann"],
    remove_label_ids: ["l-old"],
  });
  expect(JSON.parse(JSON.stringify(intakeUpdateBody(changeBody({ name: "Only" }))))).toEqual({ name: "Only" });
});

it.each<[keyof IssueChange, IssueChange]>([
  ["state_id", { name: "x", state_id: "s-todo" }],
  ["sort_order", { sort_order: 500 }],
  ["start_date", { start_date: "2026-11-01" }],
  ["parent_id", { parent_id: null }],
  ["cycle_id", { cycle_id: "c-1" }],
  ["modules", { modules: { remove: ["m-1"] } }],
])(
  "refuses an intake's change that gives %s, a field nerve does not take of one, as nerve's 409 says it",
  (_, body) => {
    const triage = new ApiError(409, { status: 409, code: "issue.in_triage", title: "Conflict" });
    expect(errorMessageKey(refusalOf(body))).toBe(errorMessageKey(triage));
  }
);
