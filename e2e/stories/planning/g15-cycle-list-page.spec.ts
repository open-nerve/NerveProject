import { moveWithinApp } from "../../fixtures/addresses";
import { readProjectPreferences } from "../../fixtures/api";
import { anotherTabSignsIn } from "../../fixtures/auth";
import { followAccessToken } from "../../fixtures/browser";
import { turnCycles } from "../../fixtures/cycle-pages";
import { changeCyclePreferences, cyclePreferencesRead } from "../../fixtures/cycles";
import { closedByEscape, modalDialog } from "../../fixtures/dialogs";
import { displayPanel } from "../../fixtures/issue-filters-page";
import { expectListOrder, scrollToLastListRow } from "../../fixtures/issue-list-page";
import { listIssues, type Issue } from "../../fixtures/issues";
import { saveButton } from "../../fixtures/locators/controls";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { dialogDescription, newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { addIssueButton, groupHeaders, issueBlock, listGroup } from "../../fixtures/locators/issue-list";
import { groupByToggle } from "../../fixtures/locators/list-controls";
import {
  chooseFromRow,
  cycleListWorld,
  deleteAttachment,
  dialogReads,
  headerCount,
  listQueries,
  loadedAnew,
  openListPage,
  quickAddButton,
  quietEachTime,
  rowEntries,
  rowOptions,
  shownItems,
  tableOrder,
  weekdayThisMonth,
  workItemLayoutButton,
} from "../../fixtures/planning-list-pages";
import { expectPages, ids, idsDown, memberships } from "../../fixtures/planning-lists";
import { bodiesSent } from "../../fixtures/requests";
import { storedFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";
import { toast } from "../../fixtures/toasts";

// G15, a cycle's page's work items (M6 P5b spec 2.1, 2.6, 2.10; M4 handoffs M6-01, M6-02; M5 handoff M5-M6-02), as
// mem uses them in his browser: the cycle's own work items in each layout under the page's own preferences, an
// archived cycle's read-only, nothing read while the project's cycles are off; the pages of a list, its counts after a
// write across its groups and an archiving, its attachments; the page's new work items joining the cycle in one
// request, a removal from the cycle, an ended cycle offering neither; and a row's dialog outliving its row. Each page
// ends without an unexpected failure (expectListPageQuiet). The world is made through the API, nerve's answers are
// read back through it and the database.

// Now's page lists only Now's work items in the list, the board, the calendar and the table, each layout saved as the
// page's own; its grouping and a property, changed, stay when the page is loaded again and Web's own preferences do
// not change; Old's page, archived, lists its own read-only; with Web's cycles off Now's page, loaded again, reads
// neither its preferences nor its work items.
test("G15 (page): a cycle's page lists its own work items in each layout, saved as the page's own", async ({
  api,
  baseURL,
  browser,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  const due = weekdayThisMonth();
  const [now, other, old] = [await w.cycle("Now"), await w.cycle("Other"), await w.cycle("Old")];
  await w.item("Plan", { cycle_id: now.id, target_date: due });
  const build = await w.item("Build", { cycle_id: now.id, target_date: due, priority: "high" });
  await w.item("Elsewhere", { cycle_id: other.id, target_date: due });
  await w.item("Loose", { target_date: due });
  await w.item("Shipped", { cycle_id: old.id, target_date: due });
  await w.end(old.id, true);
  const token = w.mem.tokens.access_token;
  const projectPreferences = await readProjectPreferences(api, token, w.web.id);
  // Now's page as nerve keeps it for mem: its layout, its grouping and whether it shows the work items' IDs
  const saved = async () => {
    const read = await cyclePreferencesRead(api, token, now.id);
    if (!("preferences" in read)) throw new Error(`Now's preferences: ${JSON.stringify(read)}`);
    const { display_filters, display_properties } = read.preferences;
    return { layout: display_filters.layout, group_by: display_filters.group_by, id: display_properties.key };
  };

  const { page, watch } = await openListPage(signedInPage, w.mem, w.path(now.id));
  const quiet = quietEachTime(page, watch);
  // Each layout lists Now's two work items, each in that layout's own place for it (a list's group, a board's column of
  // its state, the calendar's day of its date, the table), and nerve keeps the layout as the page's own.
  const places = {
    List: groupHeaders(page).locator("../.."),
    Board: page.locator(`[id^="${build.state_id}__"]`),
    Calendar: page.locator(`button[aria-label="${due}"]`).locator("xpath=preceding-sibling::div[1]"),
    Table: page.getByRole("table"),
  };
  await (
    [
      ["List", "list"],
      ["Board", "kanban"],
      ["Calendar", "calendar"],
      ["Table", "spreadsheet"],
    ] as const
  ).reduce(async (before, [layout, key]) => {
    await before;
    await test.step(`the ${layout.toLowerCase()} layout`, async () => {
      if ((await workItemLayoutButton(page, layout).getAttribute("aria-pressed")) !== "true")
        await workItemLayoutButton(page, layout).click();
      await expect(workItemLayoutButton(page, layout)).toHaveAttribute("aria-pressed", "true");
      await expect(places[layout].filter({ has: rowOptions(page, "Build") })).toHaveCount(1);
      await expect(places[layout].filter({ has: rowOptions(page, "Plan") })).toHaveCount(1);
      await expect.poll(() => shownItems(page)).toEqual(["Build", "Plan"]);
      await expect.poll(async () => (await saved()).layout).toBe(key);
      await quiet();
    });
  }, Promise.resolve());

  // The list grouped by priority, without the work items' IDs: as the page's own preferences, which it shows when
  // loaded again, in another browser of mem's.
  await workItemLayoutButton(page, "List").click();
  const panel = await displayPanel(page);
  const groupBy = groupByToggle(panel);
  if ((await groupBy.getAttribute("aria-expanded")) !== "true") await groupBy.click();
  await groupBy.locator("../..").getByRole("button", { name: "Priority", exact: true }).click();
  await panel.getByRole("button", { name: "ID", exact: true }).click();
  await expect(panel.getByRole("button", { name: "ID", exact: true })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect.poll(saved).toEqual({ layout: "list", group_by: "priority", id: false });
  await loadedAnew(browser, baseURL ?? "", api, w.mem, w.path(now.id), async (again) => {
    await expect(workItemLayoutButton(again, "List")).toHaveAttribute("aria-pressed", "true");
    await expectListOrder(listGroup(again, "High"), [build.id]);
    await expect.poll(() => shownItems(again)).toEqual(["Build", "Plan"]);
    await expect((await displayPanel(again)).getByRole("button", { name: "ID", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    await again.keyboard.press("Escape");
  });
  expect(await readProjectPreferences(api, token, w.web.id), "Web's own preferences").toEqual(projectPreferences);
  await quiet();

  // Old's page, archived: its own work item, which offers no change; no new work item.
  await moveWithinApp(page, w.path(old.id), () => expect.poll(() => shownItems(page)).toEqual(["Shipped"]));
  expect(await rowEntries(page, "Shipped")).toEqual(["Open in new tab", "Copy link"]);
  await expect(addIssueButton(page)).toHaveCount(0);
  await quiet();

  // Web's cycles off: Now's page, loaded again, shows that, and reads neither its preferences nor its work items.
  await turnCycles(api, w.token, w.web, false);
  // the page has not read Web again: it shows Now's work items, read before Web's cycles were turned off
  await moveWithinApp(page, w.path(now.id), () => expect.poll(() => shownItems(page)).toEqual(["Build", "Plan"]));
  await quiet();
  await loadedAnew(browser, baseURL ?? "", api, w.mem, w.path(now.id), async (again, seen) => {
    await expect(again.getByText("Cycles is not enabled for this project.", { exact: true })).toBeVisible();
    await expect(workItemLayoutButton(again, "List")).toHaveCount(0);
    expect(
      seen.apiRequests.filter(
        (request) => request.endsWith(`/projects/${w.web.id}/issues`) || request.includes("/me/cycles/")
      )
    ).toEqual([]);
  });
});

// Now's 51 work items, two with real attachments (1 and 3), page by attachments both ways in the list, each once, as
// nerve pages them; the table shows each count and sorts by it, and after a sign-in anew shows the counts an added and
// a deleted attachment leave; a state changed across the list's groups and an archiving change the counts as nerve
// answers.
test("G15 (page): a cycle's 51 work items page by attachments both ways in the list and the table", async ({
  api,
  context,
  signedInPage,
}, testInfo) => {
  test.setTimeout(90_000);
  const w = await cycleListWorld(api, testInfo);
  const [now, other] = [await w.cycle("Now"), await w.cycle("Other")];
  const todo = w.states.Todo ?? "";
  const made = await Array.from({ length: 51 }, (_, n) => `W${String(n + 1).padStart(2, "0")}`).reduce(
    async (before, name) => [...(await before), await w.item(name, { cycle_id: now.id, state_id: todo })],
    Promise.resolve([] as Issue[])
  );
  await w.item("Loose", { state_id: todo });
  await w.item("Elsewhere", { cycle_id: other.id, state_id: todo });
  const [one, three] = [made[6]!, made[22]!];
  const attach = (issue: Issue, name: string) =>
    storedFile(
      api,
      w.token,
      "ISSUE_ATTACHMENT",
      { kind: "issue", id: issue.id },
      Buffer.from(name),
      "text/plain",
      name
    );
  await attach(one, "one.txt");
  const threes = [await attach(three, "a.txt"), await attach(three, "b.txt"), await attach(three, "c.txt")];
  const zeros = made.filter((issue) => issue !== one && issue !== three);
  const down = [three.id, one.id, ...idsDown(...zeros)];
  const up = [...ids(...zeros), one.id, three.id];
  // the API pages the cycle's list by attachments both ways, each work item once, the last page without a cursor
  const token = w.mem.tokens.access_token;
  await expectPages(
    (cursor) =>
      listIssues(api, token, w.web.id, { cycle_id: [now.id], order_by: "-attachment_count", limit: 50, cursor }),
    down,
    50
  );
  await expectPages(
    (cursor) =>
      listIssues(api, token, w.web.id, { cycle_id: [now.id], order_by: "attachment_count", limit: 50, cursor }),
    up,
    50
  );
  // Now's page as nerve keeps it for mem
  const preferences = async () => {
    const read = await cyclePreferencesRead(api, token, now.id);
    if (!("preferences" in read)) throw new Error(`Now's preferences: ${JSON.stringify(read)}`);
    return read.preferences;
  };
  const { display_filters, display_properties } = await preferences();
  await changeCyclePreferences(api, token, now.id, {
    display_filters: {
      ...display_filters,
      layout: "list",
      group_by: "state_id",
      order_by: "-attachment_count",
      show_empty_groups: false,
    },
    display_properties: { ...display_properties, attachment_count: true },
  });

  const { page, watch } = await openListPage(signedInPage, w.mem, w.path(now.id));
  const queries = listQueries(page, w.web.id);
  const quiet = quietEachTime(page, watch);
  const group = listGroup(page, "Todo");
  // Each way: the first 50, then the rest from the group's cursor, each once; no more to load.
  const pages = async (want: string[]) => {
    await expectListOrder(group, want.slice(0, 50));
    await expect(groupHeaders(group)).toHaveText("Todo51");
    await scrollToLastListRow(group);
    await group.getByRole("button", { name: "Load more" }).click();
    await expectListOrder(group, want);
    await expect(group.getByRole("button", { name: "Load more" })).toHaveCount(0);
  };
  // the rows of the two first, with their counts
  await expect(issueBlock(page, three.id)).toContainText("Attachments3");
  await expect(issueBlock(page, one.id)).toContainText("Attachments1");
  await pages(down);
  expect(Object.fromEntries(queries.find((query) => query.has("cursor"))!)).toMatchObject({
    cycle_id: now.id,
    group_by: "state_id",
    group_key: todo,
    order_by: "-attachment_count",
    limit: "50",
  });
  await quiet();

  // The table sorted by its header, the fewest attachments first: the page's own order, which nerve keeps, and by
  // which the list then pages the other way. Sorted back, the most first, the table shows each count.
  await workItemLayoutButton(page, "Table").click();
  const table = page.getByRole("table");
  const heading = table.getByRole("columnheader", { name: "Attachments", exact: true });
  const sortBy = async (label: string, direction: string, first: string[]) => {
    await heading.getByRole("button").click();
    await page.getByRole("menuitem", { name: label, exact: true }).click();
    await expect(heading).toHaveAttribute("aria-sort", direction);
    await expect.poll(async () => (await tableOrder(page)).slice(0, 2)).toEqual(first);
  };
  await sortBy("Least Most", "ascending", up.slice(0, 2));
  await expect.poll(async () => (await preferences()).display_filters.order_by).toBe("attachment_count");
  await workItemLayoutButton(page, "List").click();
  await pages(up);
  await quiet();
  await workItemLayoutButton(page, "Table").click();
  await sortBy("Most Least", "descending", down.slice(0, 2));
  const cell = (issue: Issue) => table.locator("tr").filter({ has: page.locator(`td[data-issue-id="${issue.id}"]`) });
  await expect(cell(three)).toContainText("3 attachments");
  await expect(cell(one)).toContainText("1 attachment");
  // the first without attachments, in the order shown
  await expect(cell(zeros.find((issue) => issue.id === down[2])!)).toContainText("0 attachments");
  await quiet();

  // One more attachment of the one, one fewer of the three; mem signs in anew in another tab, and the page reads the
  // counts nerve now gives.
  const accessToken = followAccessToken(page);
  await attach(one, "two.txt");
  await deleteAttachment(api, w.token, threes[0]!.id);
  const before = accessToken();
  await (await anotherTabSignsIn(context, api, w.mem.email)).close();
  await expect(cell(one)).toContainText("2 attachments");
  await expect(cell(three)).toContainText("2 attachments");
  expect(accessToken(), "the page reads as the new sign-in").not.toBe(before);
  await quiet();

  // The list again: the first row moved from Todo to Done, then archived; the groups and the page count as nerve does.
  await workItemLayoutButton(page, "List").click();
  const first = await group
    .locator('[id^="issue_"]')
    .first()
    .evaluate((row) => row.id.split("_")[1]);
  const moved = made.find((issue) => issue.id === first)!;
  await issueBlock(page, moved.id).getByRole("button", { name: "State: Todo", exact: true }).click();
  await page.getByRole("option", { name: "Done", exact: true }).click();
  await expect(groupHeaders(group)).toHaveText("Todo50");
  await expect(groupHeaders(listGroup(page, "Done"))).toHaveText("Done1");
  await expect(headerCount(page, "Now")).toHaveText("51");
  await scrollToLastListRow(listGroup(page, "Done"));
  await chooseFromRow(page, moved.name, "Archive");
  await modalDialog(page).getByRole("button", { name: "Archive", exact: true }).click();
  await expect(issueBlock(page, moved.id)).toHaveCount(0);
  await expect(listGroup(page, "Done")).toHaveCount(0);
  await expect(groupHeaders(group)).toHaveText("Todo50");
  await expect(headerCount(page, "Now")).toHaveText("50");
  expect((await listIssues(api, token, w.web.id, { cycle_id: [now.id], limit: 1 })).total).toBe(50);
  await quiet();
});

test("G15 (page): work items made and moved on a cycle's page join and leave it", async ({
  api,
  browserName,
  db,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  const [now, ended] = [await w.cycle("Now"), await w.cycle("Ended")];
  const keep = await w.item("Keep", { cycle_id: now.id });
  const leave = await w.item("Leave", { cycle_id: now.id });
  await w.item("Finished", { cycle_id: ended.id });
  await w.end(ended.id);

  const { page, watch } = await openListPage(signedInPage, w.mem, w.path(now.id));
  const quiet = quietEachTime(page, watch);
  const created = `/api/v0/projects/${w.web.id}/issues`;
  const bodies = await bodiesSent(page, browserName, "POST", created);
  await expect.poll(() => shownItems(page)).toEqual(["Keep", "Leave"]);

  const from = watch.apiRequests.length;
  const form =
    await test.step("The header's new work item: the dialog keeps to Web, and its one request names Now", async () => {
      await addIssueButton(page).click();
      const form = newIssueDialog(page);
      await expect(form.getByRole("button", { name: "Project: Web", exact: true })).toBeDisabled();
      await titleField(form).fill("Made in the header");
      return form;
    });
  await test.step("The description's editor mounts late and moves Save down, and a save before it is refused", async () => {
    // Wait (M8 P4 spec 2.10).
    await expect(dialogDescription(form)).toBeVisible();
    await saveButton(form).click();
    await expect(form).toHaveCount(0);
  });
  await test.step("A quick one at the list's end, by its name and Enter", async () => {
    await quickAddButton(page).click();
    await issueTitle(page).fill("Made quickly");
    await page.keyboard.press("Enter");
    await expect.poll(() => shownItems(page)).toEqual(["Keep", "Leave", "Made in the header", "Made quickly"]);
    expect(bodies.map((body) => (body as { name: string; cycle_id?: string }).cycle_id)).toEqual([now.id, now.id]);
    expect(
      watch.apiRequests.slice(from).filter((request) => !request.startsWith("GET ")),
      "the writes of the two"
    ).toEqual([`POST ${created}`, `POST ${created}`]);
  });

  await test.step("Leave removed from Now: one change to no cycle; its row leaves and the page says so", async () => {
    const changes = await bodiesSent(page, browserName, "PATCH", `/api/v0/issues/${leave.id}`);
    await chooseFromRow(page, "Leave", "Remove from cycle");
    await expect(toast(page, "Work item removed from the cycle successfully.")).toBeVisible();
    await expect.poll(() => shownItems(page)).toEqual(["Keep", "Made in the header", "Made quickly"]);
    expect(changes).toEqual([{ cycle_id: null }]);
    expect(
      (await memberships(db, w.web.id)).filter((row) => row.target === "Now"),
      "Now's rows: the two new ones joined, Leave's removed"
    ).toEqual([
      { kind: "cycle", target: "Now", archived: false, item: "Keep", removed: false },
      { kind: "cycle", target: "Now", archived: false, item: "Leave", removed: true },
      { kind: "cycle", target: "Now", archived: false, item: "Made in the header", removed: false },
      { kind: "cycle", target: "Now", archived: false, item: "Made quickly", removed: false },
    ]);
    await quiet();
  });

  const editStays = async () => {
    await dialogReads(page, keep.id, w.web.id, () => chooseFromRow(page, "Keep", "Edit"));
    await expect(titleField(modalDialog(page))).toHaveValue("Keep");
    expect(await closedByEscape(page)).toBe(true);
  };
  await test.step("Keep's edit dialog, on Now's page and then on Web's", async () => {
    // The dialog reads Keep alone, the list as it was behind it.
    await editStays();
  });
  await test.step("Until Web's page is drawn, its route's module in and its render done, Now's page stays", async () => {
    // And Keep's row there answers: Web's page is there once it has read its own list (no cycle in the query),
    // drawn from that answer.
    const webList = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === "GET" &&
        url.pathname === `/api/v0/projects/${w.web.id}/issues` &&
        !url.searchParams.has("cycle_id")
      );
    });
    await moveWithinApp(page, w.projectPath, () => webList);
    await expect(rowOptions(page, "Keep")).toBeVisible();
    await editStays();
    await quiet();
  });

  await test.step("Ended's page: its work item offers only to be opened or linked", async () => {
    // No new work item, in the header or the list.
    await moveWithinApp(page, w.path(ended.id), () => expect.poll(() => shownItems(page)).toEqual(["Finished"]));
    expect(await rowEntries(page, "Finished")).toEqual(["Open in new tab", "Copy link"]);
    await expect(addIssueButton(page)).toHaveCount(0);
    await expect(quickAddButton(page)).toHaveCount(0);
    await quiet();
  });
});
