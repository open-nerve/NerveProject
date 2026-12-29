// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { SWRConfig, type SWRConfiguration } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, host, key, root, settle, takeDown, type } from "@/lib/fake-dom";
import { issueOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { projectOf, stateOf } from "@/store/project/fake-projects";
import { json } from "@/lib/auth/fake-nerve";
import { ModalCore } from "@nerve/ui";
import { ShortcutHandler } from "@/lib/power-k/shortcut-handler";
import { contextOf, pageCommandOf } from "@/lib/power-k/fake-power-k";
import type { TPowerKContext } from "@/lib/power-k/types";
import { TopNavPowerK } from "./top-nav-power-k";
import { StoreContext } from "@/hooks/store/store-context";

const ui = vi.hoisted(() => ({
  params: { workspaceSlug: "ws", projectId: "A" },
  navigate: vi.fn(),
  /** What the box gives the list of the commands. */
  list: undefined as { context: TPowerKContext } | undefined,
}));
// The unrelated command categories are not part of this search-host contract.
vi.mock("@/components/power-k/ui/pages/default", () => ({
  PowerKModalDefaultPage: (props: NonNullable<typeof ui.list>) => {
    ui.list = props;
    return null;
  },
}));
vi.mock("@/components/power-k/ui/pages/context-based", () => ({}));
vi.mock("react-router", async (original) => {
  const { useSyncExternalStore } = await import("react");
  return {
    ...(await original<typeof import("react-router")>()),
    useParams: () =>
      useSyncExternalStore(
        (notify) => {
          window.addEventListener("routechange", notify);
          return () => window.removeEventListener("routechange", notify);
        },
        () => ui.params
      ),
    useNavigate: () => ui.navigate,
  };
});

let tab: Awaited<ReturnType<typeof issueStoreTab>>, config: SWRConfiguration;
const scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
const input = () => host.querySelector<HTMLInputElement>('input[type="text"]')!;
const searches = () => tab.nerve.calls.filter((call) => call.path.endsWith("/issue-search"));
const options = () => [...host.querySelectorAll('[role="option"]')].map((element) => element.textContent);
async function ask(value: string) {
  await act(async () => {
    input().dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    input().focus();
  });
  await type(input(), value);
}
const answer = (id: string, project = "A", index = searches().length - 1) =>
  act(async () => searches()[index]!.answer(json(200, { data: [{ ...issueOf(id, project), sequence_id: 9 }] })));
beforeEach(async () => {
  vi.useFakeTimers();
  // oxlint-disable-next-line no-extend-native -- jsdom lacks scrolling; actual keyboard focus is verified in I18.
  HTMLElement.prototype.scrollIntoView = vi.fn();
  ui.params = { workspaceSlug: "ws", projectId: "A" };
  ui.navigate.mockReset();
  tab = await issueStoreTab();
  const other = projectOf("B", tab.workspace.id, { id: "B" });
  tab.nerve.respond = (call) => {
    if (/workspaces\/[^/]+\/projects$/.test(call.path)) call.answer(json(200, { data: [tab.project, other] }));
    else if (call.path.endsWith("/states")) {
      const project = tab.app.projectRoot.project.getProjectById(call.path.split("/").at(-2))!;
      call.answer(json(200, { data: [stateOf(project, "Todo", "unstarted", 1, { id: "state" })] }));
    }
  };
  config = { provider: () => new Map(), dedupingInterval: 0 };
  await draw(
    <SWRConfig value={config}>
      <TopNavPowerK />
    </SWRConfig>,
    tab.app
  );
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
  // oxlint-disable-next-line no-extend-native -- restore the original test-environment descriptor.
  if (scrollDescriptor) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", scrollDescriptor);
  else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

it("the top search sends its own native query while the modal is closed and keeps server matches", async () => {
  expect(tab.app.powerK.isPowerKModalOpen).toBe(false);
  await ask("0009");
  await settle(500);
  expect(searches()).toHaveLength(1);
  expect(searches()[0]!.query).toEqual({ q: "0009", project_id: "A" });
  await answer("Unrelated title");
  expect(options()).toEqual(["A-9Unrelated title"]);
  await key("Enter", { isComposing: true }, input());
  expect(ui.navigate).not.toHaveBeenCalled();
  await key("Enter", { keyCode: 229 }, input());
  expect(ui.navigate).not.toHaveBeenCalled();
  await key("Enter", {}, input());
  expect(ui.navigate).toHaveBeenCalledExactlyOnceWith("/ws/browse/A-9");
  expect(input().value).toBe("");
  expect(options()).toEqual([]);
  expect(tab.app.powerK.isPowerKModalOpen).toBe(false);
});

it("a route change closes the top host and retires its held response before reopening", async () => {
  await ask("old");
  await settle(500);
  expect(searches()).toHaveLength(1);
  await act(async () => {
    ui.params = { workspaceSlug: "ws", projectId: "B" };
    window.dispatchEvent(new Event("routechange"));
  });
  expect(input().value).toBe("");
  expect(host.querySelector("[cmdk-list]")).toBeNull();
  await answer("old answer", "A", 0);
  expect(options()).toEqual([]);
  await ask("old");
  await settle(500);
  expect(searches()).toHaveLength(2);
  expect(searches()[1]!.query).toEqual({ q: "old", project_id: "B" });
  await answer("current answer", "B", 1);
  expect(options()).toEqual(["B-9current answer"]);
});

it("arrow keys select later native results without moving focus out of the search input", async () => {
  await ask("match");
  await settle(500);
  await act(async () =>
    searches()[0]!.answer(
      json(200, {
        data: [
          { ...issueOf("first", "A"), sequence_id: 9 },
          { ...issueOf("second", "A"), sequence_id: 10 },
        ],
      })
    )
  );
  await key("ArrowDown", {}, input());
  expect(document.activeElement).toBe(input());
  expect(host.querySelector('[role="option"][aria-selected="true"]')?.textContent).toBe("A-10second");
  await key("ArrowUp", {}, input());
  expect(document.activeElement).toBe(input());
  expect(host.querySelector('[role="option"][aria-selected="true"]')?.textContent).toBe("A-9first");
});

it.each(["ctrlKey", "metaKey"] as const)(
  "top search consumes closing %s+K before document opens the modal",
  async (modifier) => {
    const handler = new ShortcutHandler(
      tab.app.powerK.commandRegistry,
      () => contextOf({ params: ui.params, navigate: ui.navigate }),
      () => tab.app.powerK.togglePowerKModal(true)
    );
    document.addEventListener("keydown", handler.handleKeyDown);
    try {
      await ask("held");
      await key("k", { [modifier]: true }, input());
      expect(input().value).toBe("");
      expect(tab.app.powerK.isPowerKModalOpen).toBe(false);
    } finally {
      document.removeEventListener("keydown", handler.handleKeyDown);
      handler.destroy();
    }
  }
);

it("the page's search command opens the panel and puts the focus in the box; a focus given back to it opens nothing, and the box takes the command with it as it goes", async () => {
  const panel = () => host.querySelector("[cmdk-list]");
  await act(async () => input().focus());
  expect(panel()).toBeNull();
  await act(async () => input().blur());
  await act(async () => tab.app.powerK.openTopNavSearch!());
  expect(panel()).not.toBeNull();
  expect(document.activeElement).toBe(input());
  // the browser's own find opens nothing here
  await key("Escape", {}, input());
  expect(panel()).toBeNull();
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "f", metaKey: true }));
    input().focus();
  });
  expect(panel()).toBeNull();
  await draw(null);
  expect(tab.app.powerK.openTopNavSearch).toBeNull();
});

it("a press on the box opens the panel where the box has the focus already, as Tab gave it, too", async () => {
  await act(async () => input().focus());
  expect(host.querySelector("[cmdk-list]")).toBeNull();
  await act(async () => void input().dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  expect(host.querySelector("[cmdk-list]")).not.toBeNull();
  // and the press is over with: the focus given back later opens nothing
  await key("Escape", {}, input());
  await act(async () => input().focus());
  expect(host.querySelector("[cmdk-list]")).toBeNull();
});

it.each(["Escape", "a command picked with the arrow keys"])(
  "the box closed by %s takes back no focus as a dialog opened since closes: the page's keys are the page's",
  async (how) => {
    const palette = (isOpen: boolean) =>
      act(async () => {
        root.render(
          <StoreContext.Provider value={tab.app}>
            <SWRConfig value={config}>
              <TopNavPowerK />
              <ModalCore isOpen={isOpen} handleClose={() => {}}>
                <input aria-label="palette" />
              </ModalCore>
            </SWRConfig>
          </StoreContext.Provider>
        );
        await vi.advanceTimersByTimeAsync(50);
      });
    await palette(false);
    await ask("held");
    if (how === "Escape") {
      await key("Escape", {}, input());
      await key("Escape", {}, input());
    } else {
      await settle(500);
      await answer("a");
      await key("ArrowDown", {}, input());
      await key("Enter", {}, input());
    }
    expect(host.querySelector("[cmdk-list]")).toBeNull();
    await palette(true);
    await act(async () => document.querySelector<HTMLInputElement>('[aria-label="palette"]')!.focus());
    await palette(false);
    await settle(500);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).not.toBe(input());
  }
);

it("Escape empties the search first, the cursor still in the box, and closes the box once it is empty", async () => {
  const open = () => host.querySelector("[cmdk-list]") !== null;
  await ask("held");
  await key("Escape", { isComposing: true }, input());
  expect([input().value, open()]).toEqual(["held", true]);
  await key("Escape", {}, input());
  expect([input().value, open(), document.activeElement === input()]).toEqual(["", true, true]);
  await key("Escape", {}, input());
  expect([open(), document.activeElement === input()]).toEqual([false, false]);
});

it("Backspace in the empty box takes the page's own commands away, until it opens again", async () => {
  const shown = () => ui.list?.context.shouldShowContextBasedActions;
  await act(async () => tab.app.powerK.openTopNavSearch!());
  await key("Backspace", { isComposing: true }, input());
  expect(shown()).toBe(true);
  await key("Backspace", {}, input());
  expect(shown()).toBe(false);
  await key("Escape", {}, input());
  await act(async () => tab.app.powerK.openTopNavSearch!());
  expect(shown()).toBe(true);
});

it("Backspace on a command's page goes back to the commands, the page's own among them", async () => {
  await act(async () => tab.app.powerK.openTopNavSearch!());
  const page = pageCommandOf("open_project", () => <span data-page />);
  await act(async () => ui.list!.context.setActiveCommand(page));
  expect(host.querySelector("[data-page]")).not.toBeNull();
  await key("Backspace", {}, input());
  expect(host.querySelector("[data-page]")).toBeNull();
  expect(ui.list!.context).toMatchObject({ activeCommand: null, shouldShowContextBasedActions: true });
});
