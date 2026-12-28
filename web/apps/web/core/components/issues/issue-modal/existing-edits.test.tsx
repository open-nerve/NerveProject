// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the form of an existing work item or draft sends: what the user edited, and nothing when he edited nothing.
import { act } from "react";
import { expect, it } from "vitest";
import { click, host, type } from "@/lib/fake-dom";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { draftOf } from "@/store/issue/fake-issues";
import { close, dirty, mountExisting, original, submit, tab, useFormFixture, writes } from "./fake-form";

useFormFixture();
it.each(["issue", "draft"] as const)(
  "an existing %s that was only opened is closed without a question or a write",
  async (kind) => {
    await mountExisting(kind);
    expect(dirty()).toBe("false");
    await click("discard");
    expect(close).toHaveBeenCalledOnce();
    expect(host.textContent).not.toContain("save_this_draft");
    expect(writes()).toEqual([]);
  }
);
it.each(["issue", "draft"] as const)("the description edited in an existing %s is saved", async (kind) => {
  await mountExisting(kind);
  await type(host.querySelector('textarea[aria-label="description"]'), "<p>User edit</p>");
  expect(dirty()).toBe("true");
  await submit();
  await act(async () => until(() => writes().length === 1, "explicit save"));
  const request = writes()[0]!;
  if (kind === "issue") {
    expect(request.body).toEqual({ description_html: "<p>User edit</p>" });
    await act(async () => request.answer(json(200, { ...original(), description_html: "<p>User edit</p>" })));
  } else {
    const payload = { name: "Existing", description_html: "<p>User edit</p>" };
    expect(request.body).toMatchObject({ payload });
    await act(async () => request.answer(json(200, { ...draftOf("d"), payload })));
  }
});
it("a title edit leaves out the description written elsewhere while the form was open", async () => {
  await mountExisting("issue");
  const elsewhere = { ...original(), description_html: "<p>Written elsewhere</p>" };
  await act(async () => tab.app.issue.issues.acceptRead(elsewhere, tab.app.issue.captureRead()));
  await type(host.querySelector("#name"), "Renamed");
  await submit();
  await act(async () => until(() => writes().length === 1, "title"));
  expect(writes()[0]!.body).toEqual({ name: "Renamed" });
  await act(async () => writes()[0]!.answer(json(200, { ...elsewhere, name: "Renamed" })));
  expect(close).toHaveBeenCalledOnce();
});
it("a description edited beside the title is sent with it", async () => {
  await mountExisting("issue");
  await type(host.querySelector("#name"), "Renamed");
  await type(host.querySelector('textarea[aria-label="description"]'), "<p>User edit</p>");
  await submit();
  await act(async () => until(() => writes().length === 1, "title and description"));
  expect(writes()[0]!.body).toEqual({ name: "Renamed", description_html: "<p>User edit</p>" });
  await act(async () =>
    writes()[0]!.answer(json(200, { ...original(), name: "Renamed", description_html: "<p>User edit</p>" }))
  );
});
it.each([
  { what: "nothing", edit: undefined },
  { what: "nothing but an edit put back", edit: "<p>User edit</p>" },
])("saving an existing work item with $what changed sends nothing, and closes the form as saved", async ({ edit }) => {
  await mountExisting("issue");
  if (edit) {
    await type(host.querySelector('textarea[aria-label="description"]'), edit);
    await type(host.querySelector('textarea[aria-label="description"]'), original().description_html);
  }
  expect(dirty()).toBe("false");
  await submit();
  await act(async () => until(() => close.mock.calls.length === 1, "the form's close"));
  expect(writes()).toEqual([]);
  expect(toasts.map(({ type: kind, message }) => [kind, message])).toEqual([["success", "issue_updated_successfully"]]);
});
it("a stored draft is saved whole: a title edit sends its description too", async () => {
  await mountExisting("draft");
  await type(host.querySelector("#name"), "Renamed");
  await submit();
  await act(async () => until(() => writes().length === 1, "the draft's save"));
  const payload = { name: "Renamed", description_html: "<p>Original</p>" };
  expect(writes()[0]!.body).toMatchObject({ payload });
  await act(async () => writes()[0]!.answer(json(200, { ...draftOf("d"), payload })));
});
