// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Which row of the palette is selected as its rows change, before the person has moved the selection and after: the
// host, its list, the commands' store and cmdk are real; the commands are the test's.
import { act } from "react";
import { observable } from "mobx";
import { observer } from "mobx-react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, get, key, names, settle, takeDown } from "@/lib/fake-dom";
import { pageCommandOf } from "@/lib/power-k/fake-power-k";
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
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
beforeEach(async () => {
  vi.useFakeTimers();
  ran.mockReset();
  tab = await issueStoreTab();
  await offer(run("home"), states, run("inbox"));
  await draw(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <Palette />
      </MemoryRouter>
    </SWRConfig>,
    tab.app
  );
  await settle();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

const selected = () =>
  [...document.querySelectorAll('[role="option"][aria-selected="true"]')].map((row) => row.textContent);
/** Keys pressed in the search, which has the focus. */
async function keys(...pressed: string[]) {
  for (const each of pressed) {
    // oxlint-disable-next-line no-await-in-loop
    await key(each, {}, document.querySelector('[role="combobox"]'));
    // oxlint-disable-next-line no-await-in-loop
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
