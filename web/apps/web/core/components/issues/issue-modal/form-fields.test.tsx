// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { expect, it, vi } from "vitest";
import { host, press, type } from "@/lib/fake-dom";
import { json } from "@/lib/auth/fake-nerve";
import { ApiError } from "@/lib/api-error";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { translate } from "@/lib/fake-i18n";
import { draftOf, issueDetailOf } from "@/store/issue/fake-issues";
import { issueModalUse } from "./mode";
import {
  close,
  confirmed,
  create,
  formUI,
  mountExisting,
  mountForm,
  mountNew,
  recordFocus,
  submit,
  tab,
  useFormFixture,
  writes,
} from "./fake-form";

useFormFixture();
it("an inverted date pair is described before focus and keeps the form without a write", async () => {
  await mountForm({
    projectId: "A",
    data: {
      name: "Dated",
      project_id: "A",
      description_html: "<p>Dated</p>",
      start_date: "2026-11-20",
      target_date: "2026-11-10",
    },
  });
  const focuses = recordFocus();
  await submit();
  expect(focuses.at(-1)).toEqual({ tag: "BUTTON", invalid: "true", description: "issue.calendar.due_before_start" });
  expect(host.querySelector("form")).not.toBeNull();
  expect(writes()).toEqual([]);
  expect(close).not.toHaveBeenCalled();
});
it("projectAndTitleRefusalsHaveDescriptions at the moment focus arrives", async () => {
  await mountForm();
  const focuses = recordFocus();
  await submit();
  expect(focuses.at(-1)).toEqual({ tag: "BUTTON", invalid: "true", description: "project_id_is_required" });
  expect(host.querySelector("#name")).toHaveProperty("value", "");
  expect(host.querySelector("#name")?.getAttribute("aria-invalid")).toBe("true");
  expect(host.textContent).toContain("title_is_required");
  expect(writes()).toEqual([]);
});
it("a server name refusal stays in the form and is described before focus, with no extra creation", async () => {
  await mountNew();
  const focuses = recordFocus();
  await submit();
  await act(async () => until(() => writes().length === 1, "create"));
  // An untouched state is the server's default, not an empty UUID sent to the API.
  expect(writes()[0]!.body).not.toHaveProperty("state_id");
  const refusal = new ApiError(422, {
    status: 422,
    code: "validation_failed",
    title: "Validation failed",
    errors: [{ field: "name", code: "invalid_format", message: "Invalid title" }],
  });
  await act(async () => writes()[0]!.answer(json(422, refusal.problem)));
  expect(focuses.at(-1)).toEqual({ tag: "INPUT", invalid: "true", description: "errors.field.invalid_format" });
  expect(host.querySelector<HTMLInputElement>("#name")!.value).toBe("New");
  expect(close).not.toHaveBeenCalled();
  expect(create).toHaveBeenCalledOnce();
});
it("a synchronous pending lock spans validation, confirmation and the consumer", async () => {
  await mountNew();
  await act(async () => {
    const form = host.querySelector("form")!;
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await act(async () => until(() => writes().length > 0, "first create"));
  await act(async () => vi.advanceTimersByTimeAsync(50));
  expect(create).toHaveBeenCalledOnce();
  expect(writes()).toHaveLength(1);
  await act(async () => writes()[0]!.answer(json(201, issueDetailOf("created"))));
  expect(confirmed).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(writes()).toHaveLength(1);
});
it("a failed consumer follows a confirmed creation once without inviting a second POST", async () => {
  confirmed.mockRejectedValue(new Error("consumer failed"));
  await mountNew();
  await type(host.querySelector("#name"), "Once");
  await submit();
  await act(async () => until(() => writes().length === 1, "creation"));
  await act(async () => writes()[0]!.answer(json(201, { ...issueDetailOf("created"), name: "Once" })));
  expect(close).toHaveBeenCalledOnce();
  expect(confirmed).toHaveBeenCalledOnce();
  expect(tab.app.issue.issues.getIssueById("created")?.name).toBe("Once");
  expect(writes()).toHaveLength(1);
});
it("a work item's name that nerve refuses is said under its field alone, as a new one's", async () => {
  await mountExisting("issue");
  await type(host.querySelector("#name"), "Other");
  await submit();
  await act(async () => until(() => writes().length === 1, "the edit"));
  const errors = [{ field: "name", code: "too_long", message: "Too long" }];
  const invalid = { status: 422, code: "validation_failed", title: "Invalid", errors };
  await act(async () => writes()[0]!.answer(json(422, invalid)));
  expect(host.textContent).toContain("errors.field.too_long");
  expect(toasts).toEqual([]);
  expect(close).not.toHaveBeenCalled();
});
// unlike the save before a draft's refused publish, which nerve stored
it("a work item's name typed back after nerve refused another is no change, which its next save sends", async () => {
  await mountExisting("issue");
  await type(host.querySelector("#name"), "Other");
  await submit();
  await act(async () => until(() => writes().length === 1, "the edit"));
  expect(writes()[0]!.body).toEqual({ name: "Other" });
  await act(async () => writes()[0]!.answer(json(403, { status: 403, code: "forbidden", title: "Forbidden" })));
  expect(close).not.toHaveBeenCalled();
  await type(host.querySelector("#name"), "Existing");
  await submit();
  expect(close).toHaveBeenCalledOnce();
  expect(writes()).toHaveLength(1);
});
it.each([
  { sent: true, name: "", said: "starts the next one blank" },
  { sent: false, name: "Kept", said: "keeps what it holds" },
])("once its command says that it was sent: $sent, the form $said", async ({ sent, name }) => {
  await mountForm({
    projectId: "A",
    data: { name: "Kept", project_id: "A", description_html: "<p>Kept</p>" },
    onSubmit: async () => sent,
  });
  await submit();
  expect(host.querySelector<HTMLInputElement>("#name")!.value).toBe(name);
});
it("an edit that its list has no action for is not said to be made, and the form stays", async () => {
  formUI.updates = false;
  await mountExisting("issue");
  await type(host.querySelector("#name"), "Other");
  await submit();
  expect(toasts.map(({ type: kind }) => kind)).toEqual(["error"]);
  expect(host.querySelector<HTMLInputElement>("#name")!.value).toBe("Other");
  expect(close).not.toHaveBeenCalled();
  expect(writes()).toEqual([]);
});
const NEW = { mode: { kind: "create" }, other: "save_to_drafts" } as const;
const DRAFT = {
  mode: { kind: "draft-edit", draft: draftOf("d"), offersPublish: true },
  other: "add_to_project",
} as const;
it.each([
  { ...NEW, pending: "save", says: "saving" },
  { ...NEW, pending: "save draft", says: "save" },
  { ...DRAFT, pending: "save", says: "updating" },
  { ...DRAFT, pending: "publish", says: "update" },
] as const)(
  "while the $pending of a form ($mode.kind) is out, none of its buttons can be pressed, and the save's says $says",
  async ({ mode, other, pending, says }) => {
    const { use } = issueModalUse(mode, translate);
    const handled = vi.fn(async () => true);
    const handlers = { onSubmit: handled, onPublish: async () => void handled(), onClose: () => void handled() };
    const data = { name: "Named", project_id: "A", description_html: "<p></p>" };
    await mountForm({ projectId: "A", data, pending, canSaveDraft: true, use, ...handlers });
    const buttons = [...host.querySelectorAll<HTMLButtonElement>("button")];
    const named = (name: string) => buttons.find((one) => one.textContent?.trim() === name)!;
    expect(named(says).type).toBe("submit");
    await act(async () => ["discard", says, other].forEach((name) => named(name).click()));
    expect(handled).not.toHaveBeenCalled();
  }
);

/** The ref of an editor that is still being loaded: nothing gets into it. */
const notLoaded = () => Object.defineProperty({ current: null }, "current", { get: () => null, set: () => {} });
it.each(["submit", "add_to_project"])(
  "%s while the description's editor is still being loaded says so",
  async (how) => {
    const { use } = issueModalUse({ kind: "draft-edit", draft: draftOf("d"), offersPublish: true }, translate);
    const [onSubmit, onPublish] = [vi.fn(async () => true), vi.fn(async () => {})];
    await mountForm({ use, data: { name: "Waiting" }, editorRef: notLoaded(), onSubmit, onPublish });
    if (how === "submit") await submit();
    else await press(how);
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "content_files.editor_loading" }]);
    expect([onSubmit.mock.calls, onPublish.mock.calls]).toEqual([[], []]);
  }
);
