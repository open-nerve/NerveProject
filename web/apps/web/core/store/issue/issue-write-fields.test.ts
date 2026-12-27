/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import type { IssueCreate, IssueDetail, IssueUpdate } from "@nerve/api-client";
import type { IssueChange } from "@nerve/types";
import { changeBody, createBody } from "./issue-write-fields";

/** What the client puts on the wire: it sends the body as JSON, so a field left undefined is not sent at all. */
const sent = (body: IssueCreate | IssueUpdate): unknown => JSON.parse(JSON.stringify(body));
/** A held issue's own fields spread into a request by a caller; none of them is a field of the request. */
const withHeld = <T extends object>(input: T): T => ({
  id: "x",
  project_id: "A",
  workspace_id: "W",
  sequence_id: 7,
  updated_at: "2026-11-14T00:00:00Z",
  ...input,
});

it("a creation sends the fields it names and leaves out whatever else the caller passed", () => {
  const input: IssueCreate = {
    name: "Write the notes",
    description_html: "<p>notes</p>",
    state_id: "S",
    priority: "high",
    assignee_ids: ["U"],
    label_ids: ["L"],
    start_date: "2026-11-01",
    target_date: "2026-11-30",
    parent_id: "P",
    cycle_id: "C",
  };
  expect(sent(createBody(withHeld(input)))).toStrictEqual(input);
});
it("a creation sends the cycle it is given and leaves out one it is not", () => {
  expect(sent(createBody({ name: "Write the notes", cycle_id: "C" }))).toStrictEqual({
    name: "Write the notes",
    cycle_id: "C",
  });
  expect(sent(createBody({ name: "Write the notes", cycle_id: undefined }))).toStrictEqual({ name: "Write the notes" });
});
// M6 P6b spec 2.5: the modules are passed through as the caller gives them; nerve alone decides whether they may be.
it("a creation sends the modules it is given and leaves out none it is not", () => {
  expect(sent(createBody(withHeld({ name: "Write the notes", module_ids: ["M1", "M2"] })))).toStrictEqual({
    name: "Write the notes",
    module_ids: ["M1", "M2"],
  });
  expect(sent(createBody({ name: "Write the notes", module_ids: [] }))).toStrictEqual({
    name: "Write the notes",
    module_ids: [],
  });
  expect(sent(createBody({ name: "Write the notes", module_ids: undefined }))).toStrictEqual({
    name: "Write the notes",
  });
});
it("a change sends the fields it names, and what it puts in a set and takes out of it, never the set", () => {
  const fields: IssueChange = {
    name: "Write the notes",
    description_html: "<p>notes</p>",
    state_id: "S",
    priority: "low",
    sort_order: 0,
    start_date: "2026-11-01",
    target_date: null,
    parent_id: "P",
    cycle_id: null,
  };
  expect(sent(changeBody(withHeld(fields)))).toStrictEqual(fields);
  const sets: IssueChange = { labels: { add: ["L"], remove: [] }, assignees: { remove: ["U"] }, modules: {} };
  expect(sent(changeBody(sets))).toStrictEqual({ add_label_ids: ["L"], remove_assignee_ids: ["U"] });
  const slipped = { ...withHeld({ name: "x" }), module_ids: ["Z"], modules: { add: ["B"] } } as unknown as IssueChange;
  expect(sent(changeBody(slipped)), "a whole set slipped in").toStrictEqual({ name: "x", add_module_ids: ["B"] });
});
it("a change cannot carry a whole set, from a literal or from a work item's fields", () => {
  const detail: Partial<IssueDetail> = { name: "Write the notes", module_ids: ["A"] };
  // @ts-expect-error a literal whole set is not a change
  const labels: IssueChange = { label_ids: ["A"] };
  // @ts-expect-error nor beside what is put in it
  const assignees: IssueChange = { assignee_ids: ["A"], assignees: { add: ["B"] } };
  // @ts-expect-error a work item's fields, as the rows and the spreadsheet held them, carry the whole set
  const fromDetail: IssueChange = detail;
  const change: IssueChange = { name: "Write the notes", cycle_id: null, modules: { add: ["B"], remove: ["A"] } };
  expect([labels, assignees, fromDetail, change]).toHaveLength(4);
});
