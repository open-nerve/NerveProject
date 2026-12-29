// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Which row of the palette is selected as its rows change, before the person has moved the selection and after: the
// host, its list, the commands' store and cmdk are real; the commands are the test's.
import { act, type ReactNode } from "react";
import { observable } from "mobx";
import { observer } from "mobx-react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, get, key, names, settle, takeDown, type } from "@/lib/fake-dom";
import { pageCommandOf } from "@/lib/power-k/fake-power-k";
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { TopNavPowerK } from "@/components/navigation/top-nav-power-k";
import { usePaletteContext } from "../../use-palette-context";
import { ProjectsAppPowerKCommandsList } from "./commands-list";
import { PowerKModalCommandItem } from "./command-item";
import { ProjectsAppPowerKModalWrapper } from "./wrapper";

const ran = vi.fn();
const close = () => {};
const run = (id: string): TPowerKCommandConfig => ({
  id,
  i18n_title: id,
  group: "general",
  type: "action",
  action: () => ran(id),
  closeOnSelect: false,
  isVisible: () => true,
  isEnabled: () => true,
});
const states = pageCommandOf("state", (_context, pick) =>
  ["Backlog", "Todo", "Done"].map((name) => (
    <PowerKModalCommandItem key={name} label={name} onSelect={() => pick(() => ran(name))} />
  ))
);

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
const offer = (...commands: TPowerKCommandConfig[]) =>
  act(async () => tab.app.powerK.commandRegistry.register(commands));
function Palette() {
  const context = usePaletteContext(close);
  return (
    <ProjectsAppPowerKModalWrapper
      commandsListComponent={ProjectsAppPowerKCommandsList}
      context={context}
      isOpen
      onClose={close}
    />
  );
}
const show = (host: ReactNode) =>
  draw(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>{host}</MemoryRouter>
    </SWRConfig>,
    tab.app
  );
beforeEach(async () => {
  vi.useFakeTimers();
  ran.mockReset();
  tab = await issueStoreTab();
  await offer(run("home"), states, run("inbox"));
  await show(<Palette />);
  await settle();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

/** The row a screen reader is told of: the one the search names as active. */
const told = () =>
  document.getElementById(document.querySelector('[role="combobox"]')!.getAttribute("aria-activedescendant") ?? "")
    ?.textContent;
const selected = () =>
  [...document.querySelectorAll('[role="option"][aria-selected="true"]')].map((row) => row.textContent);
/** Keys pressed in the search, which has the focus. */
async function keys(...pressed: string[]) {
  for (const each of pressed) {
    // oxlint-disable-next-line no-await-in-loop -- one key after the other
    await key(each, {}, document.querySelector('[role="combobox"]'));
    // oxlint-disable-next-line no-await-in-loop -- one key after the other
    await settle(50);
  }
}

it("is the first of the commands, then the first of a command's page, which Enter picks", async () => {
  expect(selected()).toEqual(["home"]);
  await keys("ArrowDown", "Enter");
  expect(selected()).toEqual(["Backlog"]);
  await keys("Enter");
  expect(ran.mock.calls).toEqual([["Backlog"]]);
});

it("is the command, back from its page, wherever the selection was in it", async () => {
  await keys("ArrowDown", "Enter", "ArrowDown", "ArrowDown");
  expect(selected()).toEqual(["Done"]);
  await keys("Backspace");
  expect(selected()).toEqual(["state"]);
});

it("goes to a command that comes first late, and Enter runs it", async () => {
  await offer(run("late"), run("home"), states);
  await settle();
  expect(selected()).toEqual(["late"]);
  await keys("Enter");
  expect(ran.mock.calls).toEqual([["late"]]);
});

it.each([
  { how: "arrows", move: () => keys("ArrowDown", "ArrowUp"), row: "home" },
  {
    how: "the pointer",
    move: () =>
      act(async () => {
        get("option", "inbox").dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      }),
    row: "inbox",
  },
])("stays where $how moved it as another comes first", async ({ move, row }) => {
  await move();
  await settle();
  expect(selected()).toEqual([row]);
  await offer(run("late"), run("home"), states, run("inbox"));
  await settle();
  expect(selected()).toEqual([row]);
});

it("stays on what was picked on a page that stays open, whatever comes above it", async () => {
  const more = observable.box(false);
  const Labels = observer(({ onSelect }: { onSelect: () => void }) =>
    [...(more.get() ? ["New"] : []), "Bug", "Task"].map((name) => (
      <PowerKModalCommandItem key={name} label={name} onSelect={onSelect} />
    ))
  );
  await offer({
    ...pageCommandOf("labels", (_context, pick) => <Labels onSelect={() => pick(() => more.set(true))} />),
    closeOnSelect: false,
  });
  await settle();
  await keys("Enter");
  expect(selected()).toEqual(["Bug"]);
  await keys("Enter");
  await settle();
  expect(names("option")).toEqual(["New", "Bug", "Task"]);
  expect(selected()).toEqual(["Bug"]);
});

it("is told to a screen reader as the palette opens, as the search leaves other rows, and on a command's page", async () => {
  const seen = [[selected(), told()]];
  await type(document.querySelector<HTMLInputElement>('[role="combobox"]')!, "in");
  await settle();
  seen.push([selected(), told()]);
  await type(document.querySelector<HTMLInputElement>('[role="combobox"]')!, "sta");
  await settle();
  seen.push([selected(), told()]);
  await keys("Enter");
  seen.push([selected(), told()]);
  expect(seen).toEqual([
    [["home"], "home"],
    [["inbox"], "inbox"],
    [["state"], "state"],
    [["Backlog"], "Backlog"],
  ]);
});

it("in the top navigation's box, is not moved by the keys that move the caret in its search, but by the arrows", async () => {
  await show(<TopNavPowerK />);
  const search = get("textbox", "power_k.search_commands");
  await act(async () => {
    search.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    search.focus();
  });
  await settle();
  expect(selected()).toEqual(["home"]);
  await key("Home", {}, search);
  await key("End", {}, search);
  await key("a", { ctrlKey: true }, search);
  await offer(run("late"), run("home"), states, run("inbox"));
  await settle();
  expect(selected()).toEqual(["late"]);
  await key("ArrowDown", {}, search);
  await offer(run("later"), run("late"), run("home"), states, run("inbox"));
  await settle();
  expect(selected()).toEqual(["home"]);
});

it("is moved in the palette by Home and End, and by Ctrl with n, j and p, and by no other key with Ctrl", async () => {
  const search = document.querySelector('[role="combobox"]');
  await key("a", { ctrlKey: true }, search);
  await offer(run("late"), run("home"), states, run("inbox"));
  await settle();
  expect(selected()).toEqual(["late"]);
  await key("n", { ctrlKey: true }, search);
  expect(selected()).toEqual(["home"]);
  await offer(run("later"), run("late"), run("home"), states, run("inbox"));
  await settle();
  expect(selected()).toEqual(["home"]);
});

it("is picked by a press that leaves the focus in the search", async () => {
  const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  await act(async () => void get("option", "inbox").dispatchEvent(down));
  expect(down.defaultPrevented).toBe(true);
});
