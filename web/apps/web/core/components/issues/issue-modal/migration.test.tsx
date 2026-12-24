// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { expect, it } from "vitest";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { draftOf } from "@/store/issue/fake-issues";
import {
  click,
  close,
  dirty,
  html,
  host,
  mountExisting,
  mountNew,
  original,
  submit,
  tab,
  type,
  useFormFixture,
  writes,
} from "./fake-form";

useFormFixture();
it.each(["issue", "draft"] as const)("migrationDoesNotDirtyExisting %s or start a business write", async (kind) => {
  await mountExisting(kind);
  expect(dirty()).toBe("false");
  await click("migrate description");
  expect(html()).toBe('<p data-id="migrated">Original</p>');
  expect(dirty()).toBe("false");
  expect(writes()).toEqual([]);
  await click("discard");
  expect(close).toHaveBeenCalledOnce();
  expect(host.textContent).not.toContain("save_this_draft");
  expect(writes()).toEqual([]);
});
it.each(["issue", "draft"] as const)("migrationPreservesRealEdits in an existing %s", async (kind) => {
  await mountExisting(kind);
  await type('textarea[aria-label="description"]', "<p>User edit</p>");
  expect(dirty()).toBe("true");
  await click("migrate description");
  expect(html()).toBe('<p data-id="migrated">User edit</p>');
  expect(dirty()).toBe("true");
  await submit();
  await act(async () => until(() => writes().length === 1, "explicit save"));
  const request = writes()[0]!;
  if (kind === "issue") {
    expect(request.body).toEqual({ description_html: '<p data-id="migrated">User edit</p>' });
    await act(async () =>
      request.answer(json(200, { ...original(), description_html: '<p data-id="migrated">User edit</p>' }))
    );
  } else {
    expect(request.body).toMatchObject({ payload: { description_html: '<p data-id="migrated">User edit</p>' } });
    expect(request.body).not.toHaveProperty("skip_activity");
    await act(async () =>
      request.answer(
        json(200, {
          ...draftOf("d"),
          payload: { name: "Existing", description_html: '<p data-id="migrated">User edit</p>' },
        })
      )
    );
  }
});
it("a title edit beside a description migration is sent alone, with its activity: the ids are no edit of the user's", async () => {
  await mountExisting("issue");
  await type("#name", "Renamed");
  await click("migrate description");
  expect(dirty()).toBe("true");
  await submit();
  await act(async () => until(() => writes().length === 1, "title"));
  expect(writes()[0]!.body).toEqual({ name: "Renamed" });
  await act(async () => writes()[0]!.answer(json(200, { ...original(), name: "Renamed" })));
  expect(close).toHaveBeenCalledOnce();
});
it.each([false, true])(
  "a title edit leaves out the description written elsewhere while the form was open (migrated=%s)",
  async (migrated) => {
    await mountExisting("issue");
    if (migrated) await click("migrate description");
    const elsewhere = { ...original(), description_html: "<p>Written elsewhere</p>" };
    await act(async () => tab.app.issue.issues.acceptRead(elsewhere, tab.app.issue.captureRead()));
    await type("#name", "Renamed");
    await submit();
    await act(async () => until(() => writes().length === 1, "title"));
    expect(writes()[0]!.body).toEqual({ name: "Renamed" });
    await act(async () => writes()[0]!.answer(json(200, { ...elsewhere, name: "Renamed" })));
  }
);
it("a description edited beside the title is sent with it", async () => {
  await mountExisting("issue");
  await type("#name", "Renamed");
  await type('textarea[aria-label="description"]', "<p>User edit</p>");
  await submit();
  await act(async () => until(() => writes().length === 1, "title and description"));
  expect(writes()[0]!.body).toEqual({ name: "Renamed", description_html: "<p>User edit</p>" });
  await act(async () =>
    writes()[0]!.answer(json(200, { ...original(), name: "Renamed", description_html: "<p>User edit</p>" }))
  );
});
it.each([
  { what: "nothing", migrated: false, edit: undefined },
  { what: "nothing but the block ids its editor added", migrated: true, edit: undefined },
  { what: "nothing but an edit put back", migrated: true, edit: '<p data-id="migrated">Original</p>' },
])("saving an existing work item with $what changed sends nothing, and closes the form as saved", async (row) => {
  await mountExisting("issue");
  if (row.migrated) await click("migrate description");
  if (row.edit) {
    await type('textarea[aria-label="description"]', "<p>User edit</p>");
    await type('textarea[aria-label="description"]', row.edit);
  }
  expect(dirty()).toBe("false");
  await submit();
  await act(async () => until(() => close.mock.calls.length === 1, "the form's close"));
  expect(writes()).toEqual([]);
  expect(toasts.map(({ type: kind, message }) => [kind, message])).toEqual([["success", "issue_updated_successfully"]]);
});
it("a stored draft is saved whole: a title edit sends its description with the block ids its editor added", async () => {
  await mountExisting("draft");
  await click("migrate description");
  await type("#name", "Renamed");
  await submit();
  await act(async () => until(() => writes().length === 1, "the draft's save"));
  const payload = { name: "Renamed", description_html: '<p data-id="migrated">Original</p>' };
  expect(writes()[0]!.body).toMatchObject({ payload });
  await act(async () => writes()[0]!.answer(json(200, { ...draftOf("d"), payload })));
});

it("migrationOnlyDoesNotPromptSave for a newly opened form", async () => {
  await mountNew();
  await click("migrate description");
  expect(dirty()).toBe("false");
  await click("discard");
  expect(close).toHaveBeenCalledOnce();
  expect(host.textContent).not.toContain("issue.draft.save_prompt.title");
  expect(writes()).toEqual([]);
});

it("closing saves the user's edit together with migrated HTML as a draft without a migration flag", async () => {
  await mountNew();
  await type('textarea[aria-label="description"]', "<p>Actual edit</p>");
  await click("migrate description");
  await click("discard");
  expect(host.textContent).toContain("issue.draft.save_prompt.title");
  const inner = [...host.querySelectorAll('[role="dialog"]')].at(-1)!;
  await act(async () =>
    [...inner.querySelectorAll("button")].find((node) => node.textContent === "save_to_drafts")!.click()
  );
  await act(async () => until(() => writes().length === 1, "save edited draft"));
  expect(writes()[0]).toMatchObject({
    method: "POST",
    path: "/api/v0/workspaces/ws/drafts",
    body: {
      project_id: "A",
      payload: { name: "New", description_html: '<p data-id="migrated">Actual edit</p>' },
    },
  });
  expect(writes()[0]!.body).not.toHaveProperty("skip_activity");
  await act(async () => writes()[0]!.answer(json(201, draftOf("saved"))));
  expect(close).toHaveBeenCalledOnce();
});
