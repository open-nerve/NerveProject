// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import type { Draft, IssueDraftPayload } from "@nerve/api-client";
import {
  DraftBase,
  DraftConflict,
  draftInput,
  rowInput,
  wholeDraft,
  type DraftEdits,
  type DraftField,
} from "./draft-input";
const original: IssueDraftPayload = {
  name: "before",
  description_html: "<p>keep</p>",
  priority: "urgent",
  assignee_ids: ["actor"],
  label_ids: ["label"],
  parent_id: "parent",
  start_date: "2026-10-01",
  target_date: "2026-10-30",
  state_id: "state",
};
it("a name-only edit sends the complete payload and retains every unedited legal draft field", () => {
  expect(draftInput({ name: "after" }, original)).toStrictEqual({ payload: { ...original, name: "after" } });
});
it("clearing scalar fields removes their keys, while empty arrays and strings remain explicit", () => {
  const result = draftInput(
    {
      parent_id: null,
      start_date: undefined,
      target_date: null,
      assignee_ids: [],
      label_ids: [],
      description_html: "",
      name: "",
    },
    original
  );
  expect(result).toStrictEqual({
    payload: {
      name: "",
      description_html: "",
      priority: original.priority,
      assignee_ids: [],
      label_ids: [],
      state_id: "state",
    },
  });
  expect(original.parent_id).toBe("parent");
});
it("project omission and clearing remain distinct, and native incomplete drafts are valid inputs", () => {
  expect(draftInput({})).toStrictEqual({ payload: {} });
  expect(draftInput({ project_id: null })).toStrictEqual({ project_id: null, payload: {} });
  expect(draftInput({ project_id: "A", name: "" })).toStrictEqual({ project_id: "A", payload: { name: "" } });
});
it("only generated payload keys survive, even if a caller supplies an issue or a key outside the draft contract", () => {
  const input = {
    name: "kept",
    id: "draft",
    created_by: "owner",
    cycle_id: "cycle",
    module_ids: ["module"],
    sequence_id: 123,
  };
  expect(draftInput(input, input)).toStrictEqual({
    payload: { name: "kept", cycle_id: "cycle", module_ids: ["module"] },
  });
});
const planned: IssueDraftPayload = { ...original, cycle_id: "cycle", module_ids: ["module-b", "module-a"] };
it("an edit of other fields keeps the stored cycle and modules, and an edit of them sets or replaces them", () => {
  expect(draftInput({ name: "after" }, planned)).toStrictEqual({ payload: { ...planned, name: "after" } });
  expect(draftInput({ cycle_id: "next", module_ids: ["module-c"] }, planned)).toStrictEqual({
    payload: { ...planned, cycle_id: "next", module_ids: ["module-c"] },
  });
  expect(draftInput({ cycle_id: "cycle", module_ids: ["module"] })).toStrictEqual({
    payload: { cycle_id: "cycle", module_ids: ["module"] },
  });
});
it("clearing the cycle omits it like the other references, and the modules clear like the labels", () => {
  expect(draftInput({ cycle_id: "", module_ids: null }, planned)).toStrictEqual({ payload: original });
  expect(draftInput({ cycle_id: null, module_ids: undefined }, planned)).toStrictEqual({ payload: original });
  expect(draftInput({ cycle_id: undefined, module_ids: [] }, planned)).toStrictEqual({
    payload: { ...original, module_ids: [] },
  });
});

it("form empty references and dates clear their wire keys, while empty text and arrays stay valid draft input", () => {
  expect(
    draftInput(
      {
        project_id: "",
        state_id: "",
        parent_id: "",
        start_date: "",
        target_date: "",
        name: "",
        description_html: "",
        priority: "none",
        assignee_ids: [],
        label_ids: [],
      },
      original
    )
  ).toStrictEqual({
    project_id: null,
    payload: { name: "", description_html: "", priority: "none", assignee_ids: [], label_ids: [] },
  });
});

const opened: Draft = {
  id: "d",
  workspace_id: "ws",
  project_id: "A",
  payload: planned,
  created_at: "2026-10-30T00:00:00Z",
  updated_at: "2026-10-30T00:00:00Z",
};
const since = (payload: IssueDraftPayload, project_id = opened.project_id): Draft => ({
  ...opened,
  project_id,
  payload: { ...planned, ...payload },
});
it.each<{ what: string; edits: DraftEdits; held: Draft }>([
  { what: "nothing", edits: { name: "mine" }, held: opened },
  { what: "another field", edits: { name: "mine" }, held: since({ description_html: "<p>theirs</p>" }) },
  { what: "the field to the same", edits: { name: "mine" }, held: since({ name: "mine" }) },
  { what: "the field to none, as here", edits: { cycle_id: null }, held: since({ cycle_id: undefined }) },
  { what: "what is left with its project", edits: { project_id: "B", cycle_id: null }, held: since({ cycle_id: "x" }) },
])("edits are saved over a draft in which $what was changed elsewhere", ({ edits, held }) => {
  expect(new DraftBase(opened).input(edits)(held)).toStrictEqual(draftInput(edits, held.payload));
});
it.each<{ what: string; edits: DraftEdits; held: Draft; asks: DraftField[] }>([
  { what: "a text", edits: { name: "mine" }, held: since({ name: "theirs" }), asks: ["name"] },
  { what: "a text the user cleared", edits: { name: "" }, held: since({ name: "theirs" }), asks: ["name"] },
  {
    what: "a set",
    edits: { label_ids: ["label", "mine"] },
    held: since({ label_ids: ["label", "theirs"] }),
    asks: ["label_ids"],
  },
  {
    what: "a field given none here",
    edits: { cycle_id: null },
    held: since({ cycle_id: "theirs" }),
    asks: ["cycle_id"],
  },
  { what: "the project", edits: { project_id: "A", name: "mine" }, held: since({}, "B"), asks: ["project_id"] },
  {
    what: "the project of a field",
    edits: { name: "mine", cycle_id: "mine" },
    held: since({}, "B"),
    asks: ["project_id", "cycle_id"],
  },
  {
    what: "one field of two",
    edits: { name: "mine", priority: "low" },
    held: since({ name: "theirs" }),
    asks: ["name"],
  },
  { what: "the project, moved here too", edits: { project_id: "C" }, held: since({}, "B"), asks: ["project_id"] },
])("edits are not saved over $what changed elsewhere until the user keeps them", ({ edits, held, asks }) => {
  const base = new DraftBase(opened);
  let conflict: unknown;
  try {
    base.input(edits)(held);
  } catch (error) {
    conflict = error;
  }
  expect(conflict).toBeInstanceOf(DraftConflict);
  expect((conflict as DraftConflict).draft).toBe(held);
  expect((conflict as DraftConflict).fields).toEqual(asks);
  (conflict as DraftConflict).keepEdits();
  expect(base.input(edits)(held)).toStrictEqual(draftInput(edits, held.payload));
  // Changed once more, it is asked again.
  expect(() => base.input(edits)({ ...since({ name: "later", label_ids: [], cycle_id: "later" }, "D") })).toThrow(
    DraftConflict
  );
});
it("what a form has saved itself is no change of another's", () => {
  const base = new DraftBase(opened);
  base.standOn(since({ name: "saved" }));
  expect(base.input({ name: "again" })(since({ name: "saved" })).payload.name).toBe("again");
});
const picture = (id: string) => `<image-component src="${id}"></image-component>`;
it("what a form has sent is no change of another's though its answer was lost: nerve may have it, in its own writing", () => {
  const base = new DraftBase(opened);
  base.input({ name: "sent", description_html: '<p style="text-align: center;">Sent <b>words</b></p>' })(opened);
  const stored = since({ name: "sent", description_html: '<p style="text-align: center">Sent <b>words</b></p>' });
  const again = { name: "later", description_html: "<p>Later</p>" };
  expect(base.input(again)(stored).payload).toMatchObject(again);
  expect(() => base.input(again)(since({ ...stored.payload, description_html: "<p>Others' words</p>" }))).toThrow(
    DraftConflict
  );
  // the same words, linked or in another format since
  for (const words of ['Sent <a href="/x"><b>words</b></a>', "Sent words"])
    expect(() =>
      base.input(again)(since({ name: "sent", description_html: `<p style="text-align: center">${words}</p>` }))
    ).toThrow(DraftConflict);
  base.input({ description_html: picture("mine") })(stored);
  expect(() => base.input(again)(since({ name: "sent", description_html: picture("theirs") }))).toThrow(DraftConflict);
});
it("a change on a row that names something of its project is not made once the draft is in another", () => {
  const cycle = rowInput(opened, () => ({ cycle_id: "picked" }));
  expect(cycle(since({ name: "theirs" })).payload).toMatchObject({ name: "theirs", cycle_id: "picked" });
  expect(() => cycle(since({}, "B"))).toThrow("issue.draft_changed");
  expect(rowInput(opened, () => ({ priority: "low" }))(since({}, "B")).payload.priority).toBe("low");
});
it("a whole draft takes the place of all that is held, and leaves the project it does not name", () => {
  expect(draftInput(wholeDraft({ payload: { name: "copy" } }), planned)).toStrictEqual({ payload: { name: "copy" } });
  expect(draftInput(wholeDraft({ project_id: null, payload: {} }), planned)).toStrictEqual({
    project_id: null,
    payload: {},
  });
});
