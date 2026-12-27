import { chooseByKeyboard } from "../../fixtures/menus";
import { createIssue } from "../../fixtures/issues";
import {
  expectListPageQuiet,
  issueListProject,
  openIssueList,
  saveListPreferences,
} from "../../fixtures/issue-list-page";
import { readProjectPreferences } from "../../fixtures/api";
import { unnamedControls } from "../../fixtures/names";
import { sentHeld } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

/** Whether button is in sight, nothing over it: neither the group's header nor its quick add, which stay as the rows scroll. */
const shown = (button: SVGElement | HTMLElement) => {
  const { left, top, width, height } = button.getBoundingClientRect();
  return button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
};

for (const layout of ["list", "kanban"] as const) {
  test(`I4 (page): ordered by hand, a row of the ${layout} goes up, down, to the top and to the bottom of its group by its menu, the keyboard alone, and is as dragged: one change of its order each; its menu's button keeps the focus, in sight, wherever it goes`, async ({
    api,
    db,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const seed = await issueListProject(api, info);
    const token = seed.member.token;
    // more than the window shows, so that the ends are out of sight of each other; few enough to be read at once
    const names = Array.from({ length: 28 }, (_, at) => `Item ${String(at + 1).padStart(2, "0")}`);
    const ids = new Map<string, string>();
    await names.reduce(async (before, name) => {
      await before;
      ids.set(name, (await createIssue(api, token, seed.project.id, { name })).id);
    }, Promise.resolve());
    const { display_filters } = await readProjectPreferences(api, token, seed.project.id);
    await saveListPreferences(api, seed, {
      display_filters: { ...display_filters, layout, group_by: "state_id", order_by: "sort_order" },
    });
    /** The order nerve keeps of the names. */
    const kept = async () =>
      (
        await db.query<{ name: string }>("SELECT name FROM issues WHERE project_id=$1 ORDER BY sort_order, id", [
          seed.project.id,
        ])
      ).map(({ name }) => name);
    let order = await kept();

    const { watch } = await openIssueList(page, seed);
    const options = page.getByRole("button", { name: /^Options: Item / });
    // The rows out of sight are not drawn: those that are stand in the order's part of theirs.
    const drawn = async () =>
      (await options.evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")!))).map((name) =>
        name.slice(9)
      );
    const name = order[1]!;
    const menu = page.getByRole("button", { name: `Options: ${name}`, exact: true });
    await expect(menu).toBeVisible();
    // the cards out of sight, drawn or not, are links with a name too
    expect(await unnamedControls(page)).toEqual([]);
    await menu.focus();

    /** Moves the row by its menu, the focus on its button, and checks where it is then. */
    const move = async (item: string, to: number) => {
      const held = await sentHeld(page, "PATCH", `/api/v0/issues/${ids.get(name)}`, () =>
        chooseByKeyboard(page, menu, item)
      );
      expect(Object.keys(held.body as object)).toEqual(["sort_order"]);
      expect((await held.release()).status()).toBe(200);
      order = order.filter((one) => one !== name).toSpliced(to, 0, name);
      expect(await kept()).toEqual(order);
      await expect
        .poll(async () => {
          const rows = await drawn();
          return order.join().includes(rows.join()) && rows.includes(name);
        })
        .toBe(true);
      await expect(menu).toBeFocused();
      await expect.poll(() => menu.evaluate(shown)).toBe(true);
    };
    await move("Move down", 2);
    await move("Move up", 1);
    await move("Move to bottom", names.length - 1);
    await move("Move to top", 0);
    await info.attach(`row-moves-${layout}`, { body: await page.screenshot(), contentType: "image/png" });
    await expectListPageQuiet(page, watch);
  });
}
