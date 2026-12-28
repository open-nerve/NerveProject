// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The create modal's form (P5b spec 2.1, R6, R24, R29): the submission and its follow-ups, the dialog's name, the
// "Create more" switch, the natural Tab order, the texts through keys.
import {
  answer,
  createModal,
  description,
  dialogs,
  leavePage,
  nameField,
  nameOf,
  openModal,
  selectedAddress,
  submission,
  submissions,
  submit,
  unfinishedImage,
  useCreateModalFixture,
} from "./fake-create-modal";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { button, press, type } from "@/lib/fake-dom";
import { json, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { detailOf } from "@/store/issue/intake/fake-intake";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
useCreateModalFixture();

const createMore = () => document.querySelector<HTMLElement>('[role="switch"][aria-label="create_more"]')!;
const created = detailOf("new", { project_id: "p-a", workspace_id: "id-ws" });
const success = { type: "success", title: "toast.success", message: "issue_created_successfully" };

it.each(["not loaded yet", "with an image on its way"] as const)(
  "sends nothing while the editor is not ready (%s): it says so",
  async (why) => {
    createModal.editorLoaded = why !== "not loaded yet";
    await openModal();
    if (createModal.editorLoaded) await type(description(), unfinishedImage);
    await type(nameField(), "Waiting");
    await submit();
    expect(submissions()).toEqual([]);
    const message = createModal.editorLoaded ? "content_files.image.unfinished" : "content_files.editor_loading";
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message }]);
    expect(dialogs()).toHaveLength(1);
  }
);

it("closes on success without asking, a changed form too: to the new work item, said in a toast", async () => {
  await openModal();
  await type(nameField(), "Created");
  await press("priority");
  await submit();
  await answer(await submission(), json(201, created));
  expect(dialogs()).toHaveLength(0);
  expect(createModal.close).toHaveBeenCalledTimes(1);
  expect(createModal.navigate).toHaveBeenCalledExactlyOnceWith(selectedAddress(created.id));
  expect(toasts).toEqual([success]);
});

it("sends each of two choices made before the form is drawn again", async () => {
  await openModal();
  await type(nameField(), "Both");
  await act(async () => ["priority", "labels"].forEach((choice) => button(choice).click()));
  await submit();
  expect((await submission()).body).toMatchObject({ name: "Both", priority: "high", label_ids: ["l-1"] });
});

it("with Create more on, a success empties the form and keeps it open", async () => {
  await openModal();
  await act(async () => createMore().click());
  await type(nameField(), "First");
  await type(description(), "<p>First's</p>");
  await submit();
  await answer(await submission(), json(201, created));
  expect(dialogs()).toHaveLength(1);
  expect([nameField().value, description().value]).toEqual(["", "<p></p>"]);
  expect(createModal.close).not.toHaveBeenCalled();
  expect(createModal.navigate).not.toHaveBeenCalled();
  expect(toasts).toEqual([success]);
});

const notCreated = { type: "error", title: "content_files.input.not_saved.issue Late" };
it.each([
  ["success", () => json(201, created), []],
  [
    "refusal but to tell of it by the name",
    () => problem(409, "issue.intake_disabled"),
    [{ ...notCreated, message: "errors.issue_intake_disabled" }],
  ],
])("once the page is left with the form, follows no %s (R29)", async (_what, response, said) => {
  await openModal();
  await type(nameField(), "Late");
  await submit();
  const held = await submission();
  await leavePage();
  await answer(held, response());
  expect(createModal.navigate).not.toHaveBeenCalled();
  expect(createModal.close).not.toHaveBeenCalled();
  expect(toasts).toEqual(said);
});

it("is named by its title", async () => {
  await openModal();
  expect(nameOf(dialogs()[0]!)).toBe("intake_issue.modal.title");
});

it("Create more is the switch itself, in no button, out of use while the submission is out", async () => {
  await openModal();
  expect(createMore().closest('[role="button"]')).toBeNull();
  expect(createMore().getAttribute("aria-checked")).toBe("false");
  await act(async () => createMore().click());
  expect(createMore().getAttribute("aria-checked")).toBe("true");
  await type(nameField(), "Held");
  await submit();
  await submission();
  expect(createMore().hasAttribute("data-disabled")).toBe(true);
  await act(async () => createMore().click());
  expect(createMore().getAttribute("aria-checked")).toBe("true");
});

it("its controls follow the document's order (no positive tabIndex), the properties' texts through keys", async () => {
  createModal.realProperties = true;
  await openModal();
  const dialog = dialogs()[0]!;
  const positive = [...dialog.querySelectorAll<HTMLElement>("[tabindex]")].filter((element) => element.tabIndex > 0);
  expect(positive).toEqual([]);
  expect(dialog.textContent).toContain("issue.add.assignee");
  expect(dialog.textContent).toContain("issue.add.due_date");
  expect(dialog.textContent).not.toMatch(/Assignees|Due date/);
});
