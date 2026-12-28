/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { c12Evidence } from "../../fixtures/c12-evidence";

import { addProjectMembers, createLabel, inviteAndAccept, readProjectPreferences } from "../../fixtures/api";
import { byId } from "../../fixtures/assert/issue";
import { named } from "../../fixtures/auth";
import { createIssue } from "../../fixtures/issues";
import {
  expectListPageQuiet,
  issueListProject,
  openIssueList,
  saveListPreferences,
} from "../../fixtures/issue-list-page";
import { newAccount } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";

const tableOrders = [
  { column: "Labels", key: "label", order: "label_name", ascending: "A Z", descending: "Z A" },
  { column: "Assignees", key: "assignee", order: "assignee_name", ascending: "A Z", descending: "Z A" },
  {
    column: "Sub-work item",
    key: "children",
    order: "sub_issues_count",
    ascending: "Least Most",
    descending: "Most Least",
  },
  { column: "Due date", key: "date", order: "target_date", ascending: "Old New", descending: "New Old" },
] as const;

// One story per column: re-rendering the hundred-row table after each order change takes seconds on a busy CI runner,
// and the four columns in one story used 66–96 s of a 90 s budget there (16 s locally).
for (const sort of tableOrders)
  test(`I4 (page): table ${sort.order} order traverses a real second page in both directions`, async ({
    api,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const seed = await issueListProject(api, info);
    const { member, project, slug } = seed;
    const people = await Promise.all(
      ["Alpha", "Beta"].map(async (name) => {
        const who = await newAccount(api, info, name);
        await named(api, who.token, { display_name: name });
        await inviteAndAccept(api, member.token, slug, who, 15);
        await addProjectMembers(api, member.token, project.id, [{ member_id: who.id, role: 15 }]);
        return who;
      })
    );
    const labels = await Promise.all(
      ["Alpha", "Beta"].map((name) => createLabel(api, member.token, project.id, { name }))
    );
    const rows: { id: string; label: number | null; assignee: number | null; children: number; date: string | null }[] =
      [];
    await Array.from({ length: 101 }, (_, index) => index).reduce(async (prior, index) => {
      await prior;
      const label = index % 3 === 2 ? null : index % 3;
      const assignee = index % 3 === 0 ? null : (index % 3) - 1;
      const children = index === 0 ? 1 : index === 100 ? 2 : 0;
      const date = index % 3 === 1 ? null : index % 3 === 0 ? "2026-10-01" : "2026-10-03";
      const issue = await createIssue(api, member.token, project.id, {
        name: `Table ${String(index).padStart(3, "0")}`,
        label_ids: label === null ? [] : [labels[label]!.id],
        assignee_ids: assignee === null ? [] : [people[assignee]!.id],
        ...(date ? { target_date: date } : {}),
      });
      rows.push({ id: issue.id, label, assignee, children, date });
      await Promise.all(
        Array.from({ length: children }, (_, child) =>
          createIssue(api, member.token, project.id, { name: `Child ${index}-${child}`, parent_id: issue.id })
        )
      );
    }, Promise.resolve());
    const prefs = await readProjectPreferences(api, member.token, project.id);
    await saveListPreferences(api, seed, {
      filters: {},
      display_filters: { ...prefs.display_filters, layout: "spreadsheet", order_by: "-created_at", sub_issue: false },
      display_properties: {
        ...prefs.display_properties,
        labels: true,
        assignee: true,
        due_date: true,
        sub_issue_count: true,
      },
    });
    const { watch, queries } = await openIssueList(page, seed);
    const table = page.getByRole("table");
    const tableRows = table.locator("tbody > tr");
    await (["ascending", "descending"] as const).reduce(async (prior, direction) => {
      await prior;
      await test.step(`${sort.order} ${direction}: actual header and scroll continuation`, async () => {
        const descending = direction === "descending";
        const wanted = rows
          .toSorted((a, b) => {
            const left = a[sort.key],
              right = b[sort.key];
            if (left === null && right !== null) return 1;
            if (right === null && left !== null) return -1;
            const compared = left === right ? byId(a, b) : left! < right! ? -1 : 1;
            return descending ? -compared : compared;
          })
          .map((row) => row.id);
        const order = `${descending ? "-" : ""}${sort.order}`;
        const fromQuery = queries.length;
        const heading = table.getByRole("columnheader", { name: sort.column, exact: true });
        await heading.getByRole("button").click();
        await page.getByRole("menuitem", { name: sort[direction], exact: true }).click();
        await expect
          .poll(() => queries.slice(fromQuery).some((query) => query.get("order_by") === order && !query.has("cursor")))
          .toBe(true);
        // Only the new table shows the new order's first row: the old one takes the new aria-sort before the skeleton
        // replaces it, and its 100 rows (ascending) count as 100. Rows made within 30 s draw whole (isIssueNew), so the
        // new table comes seconds after the answer on a busy runner: the skeleton stayed 5.3 s on CI 42229175694;
        // answer to first row 4.0–4.3 s at 8× CPU throttling (M8/P1a T11; H13's hundredth row 4.3 s, M7/P8 h13ci).
        await expect(tableRows.first().locator("td[data-issue-id]")).toHaveAttribute("data-issue-id", wanted[0]!, {
          timeout: 15_000,
        });
        await expect(tableRows).toHaveCount(100);
        await expect(heading).toHaveAttribute("aria-sort", direction);
        const observed = new Map<number, string>();
        await Array.from({ length: Math.ceil(wanted.length / 10) }, (_, step) => step * 10).reduce(
          async (previous, index) => {
            await previous;
            await tableRows.nth(index).scrollIntoViewIfNeeded();
            await expect(tableRows.nth(index).locator("td[data-issue-id]")).toHaveAttribute(
              "data-issue-id",
              wanted[index]!
            );
            const visible = await tableRows.evaluateAll((elements) =>
              elements.map((row, position) => ({
                position,
                id: row.querySelector("td[data-issue-id]")?.getAttribute("data-issue-id"),
              }))
            );
            for (const entry of visible) if (entry.id) observed.set(entry.position, entry.id);
          },
          Promise.resolve()
        );
        await expect(tableRows).toHaveCount(101);
        await c12Evidence(page, "B04", `table-${sort.order}-${direction}`);
        expect(wanted.map((_, index) => observed.get(index))).toEqual(wanted);
        const continuation = queries.slice(fromQuery).filter((query) => query.has("cursor"));
        expect(continuation).toHaveLength(1);
        expect(Object.fromEntries(continuation[0]!)).toMatchObject({
          order_by: order,
          limit: "100",
          sub_issue: "false",
        });
        await expect(table.getByRole("button", { name: "Load more" })).toHaveCount(0);
      });
    }, Promise.resolve());
    await expectListPageQuiet(page, watch);
  });
