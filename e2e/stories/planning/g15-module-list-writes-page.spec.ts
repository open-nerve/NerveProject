import { expectModuleRows, lastWrite } from "../../fixtures/assert/issue-planning";
import { toast } from "../../fixtures/cycle-pages";
import { modalDialog } from "../../fixtures/dialogs";
import { ascendingIds } from "../../fixtures/issue-planning";
import { issueRead } from "../../fixtures/issues";
import {
  bodiesSent,
  chooseFromRow,
  dialogReads,
  moduleListWorld,
  openListPage,
  quickAddButton,
  quietEachTime,
  rowEntries,
  shownItems,
} from "../../fixtures/planning-list-pages";
import { memberships } from "../../fixtures/planning-lists";
import { moveWithinApp } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

// G15, a module's page's writes (M6 P6b spec 2.3–2.7, 2.10; M4 handoffs M6-01, M6-02), as mem makes them in his
// browser: the page's new work items joining the module in one request each, a removal from the module that leaves the
// work item's other modules as they are, an archived one too, a row's edit dialog that outlives the page's check of it
// and changes no module, and an archived module's page offering none of these. The module's lists, their pages and
// counts are g15-module-list-page.spec.ts's. The page ends without an unexpected failure (expectListPageQuiet). The
// world is made through the API, nerve's answers are read back through it and the database.

test("G15 (page): on the module Now's page the header's new work item and a quick one each send one request, with Now, and join it; Leave, in Now, Other and Gone, archived, removed from Now, sends Other and Gone and leaves Now alone; Keep's edit dialog stays open with Keep while the page checks it, and changes its name, never its modules; Gone's page, archived, offers neither a new work item, a removal nor an edit", async ({
  api,
  browserName,
  db,
  signedInPage,
}, testInfo) => {
  const w = await moduleListWorld(api, testInfo);
  const [now, other, gone] = [await w.module("Now"), await w.module("Other"), await w.module("Gone")];
  const keep = await w.item("Keep", { module_ids: [now.id, other.id] });
  const leave = await w.item("Leave", { module_ids: [now.id, other.id, gone.id] });
  const joined = await lastWrite(db, leave.id);
  await w.archive(gone.id);

  const { page, watch } = await openListPage(signedInPage, w.mem, w.path(now.id));
  const quiet = quietEachTime(page, watch);
  const created = `/api/v0/projects/${w.web.id}/issues`;
  const bodies = await bodiesSent(page, browserName, "POST", created);
  await expect.poll(() => shownItems(page)).toEqual(["Keep", "Leave"]);

  // The header's new work item: the dialog keeps to Web, and its one request names Now.
  const from = watch.apiRequests.length;
  await page.getByRole("button", { name: "Add work item", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Create new work item", exact: true });
  await expect(form.getByRole("button", { name: "Project: Web", exact: true })).toBeDisabled();
  await form.getByRole("textbox", { name: "Title", exact: true }).fill("Made in the header");
  // The description's editor mounts late and moves Save down, and a save before it is refused: wait (M8 P4 spec 2.10).
  await expect(
    form.locator('[id="editor-container-issue-modal-editor"] .tiptap[contenteditable="true"]')
  ).toBeVisible();
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form).toHaveCount(0);
  // A quick one at the list's end, by its name and Enter.
  await quickAddButton(page).click();
  await page.getByRole("textbox", { name: "Work item title", exact: true }).fill("Made quickly");
  await page.keyboard.press("Enter");
  await expect.poll(() => shownItems(page)).toEqual(["Keep", "Leave", "Made in the header", "Made quickly"]);
  expect(bodies.map((body) => (body as { module_ids?: string[] }).module_ids)).toEqual([[now.id], [now.id]]);
  expect(
    watch.apiRequests.slice(from).filter((request) => !request.startsWith("GET ")),
    "the writes of the two"
  ).toEqual([`POST ${created}`, `POST ${created}`]);

  // Leave removed from Now: one change to the modules it is in but Now, Gone's kept though it is archived; its row
  // leaves and the page says so; in the database Leave's row of Now alone is removed, by mem, at that change.
  const changes = await bodiesSent(page, browserName, "PATCH", `/api/v0/issues/${leave.id}`);
  await chooseFromRow(page, "Leave", "Remove from module");
  await expect(toast(page, "Work item removed from the module successfully.")).toBeVisible();
  await expect.poll(() => shownItems(page)).toEqual(["Keep", "Made in the header", "Made quickly"]);
  expect(
    (await memberships(db, w.web.id)).filter((row) => row.kind === "module"),
    "Web's rows of modules: the two new ones joined Now, Leave's of Now removed, its others kept"
  ).toEqual([
    { kind: "module", target: "Gone", archived: true, item: "Leave", removed: false },
    { kind: "module", target: "Now", archived: false, item: "Keep", removed: false },
    { kind: "module", target: "Now", archived: false, item: "Leave", removed: true },
    { kind: "module", target: "Now", archived: false, item: "Made in the header", removed: false },
    { kind: "module", target: "Now", archived: false, item: "Made quickly", removed: false },
    { kind: "module", target: "Other", archived: false, item: "Keep", removed: false },
    { kind: "module", target: "Other", archived: false, item: "Leave", removed: false },
  ]);
  const removal = await lastWrite(db, leave.id);
  expect(removal.by, "who took Leave out of Now").toBe(w.mem.email);
  await expectModuleRows(db, leave.id, [
    { target: "Gone", added: joined.at, removed: null, adder: w.admin.email, by: w.admin.email },
    { target: "Now", added: joined.at, removed: removal.at, adder: w.admin.email, by: w.mem.email },
    { target: "Other", added: joined.at, removed: null, adder: w.admin.email, by: w.admin.email },
  ]);
  expect(changes).toEqual([{ module_ids: ascendingIds(other, gone) }]);
  await quiet();

  // Keep's edit dialog: it reads Keep, its sub-issues' read checks Keep and the list reads its first page again, the
  // row off the page meanwhile; the dialog stays open with Keep, and its one change renames Keep, with no modules:
  // Keep stays in Now and Other.
  const edits = await bodiesSent(page, browserName, "PATCH", `/api/v0/issues/${keep.id}`);
  await dialogReads(page, keep.id, w.web.id, () => chooseFromRow(page, "Keep", "Edit"));
  const title = modalDialog(page).getByRole("textbox", { name: "Title", exact: true });
  await expect(title).toHaveValue("Keep");
  await title.fill("Keep it");
  // The description's editor mounts after the dialog's read, and an update before it is refused: wait (M8 P4 2.10).
  await expect(
    modalDialog(page).locator('[id="editor-container-issue-modal-editor"] .tiptap[contenteditable="true"]')
  ).toBeVisible();
  await modalDialog(page).getByRole("button", { name: "Update", exact: true }).click();
  await expect(modalDialog(page)).toHaveCount(0);
  await expect.poll(() => shownItems(page)).toEqual(["Keep it", "Made in the header", "Made quickly"]);
  expect(edits, "the edit's one change").toHaveLength(1);
  expect(edits[0]).toMatchObject({ name: "Keep it" });
  expect(edits[0]).not.toHaveProperty("module_ids");
  const kept = await issueRead(api, w.token, keep.id);
  expect("issue" in kept ? kept.issue.module_ids : kept, "Keep's modules").toEqual(ascendingIds(now, other));
  await quiet();

  // Gone's page, archived: Leave, kept in it, offers only to be opened or linked; no new work item, in the header or
  // the list.
  await moveWithinApp(page, w.path(gone.id));
  await expect.poll(() => shownItems(page)).toEqual(["Leave"]);
  expect(await rowEntries(page, "Leave")).toEqual(["Open in new tab", "Copy link"]);
  await expect(page.getByRole("button", { name: "Add work item", exact: true })).toHaveCount(0);
  await expect(quickAddButton(page)).toHaveCount(0);
  await quiet();
});
