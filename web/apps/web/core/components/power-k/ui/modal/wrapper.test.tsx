// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { click, draw, host, key } from "@/lib/fake-dom";
import { contextOf, pageCommandOf } from "@/lib/power-k/fake-power-k";
import type { TPowerKCommandConfig, TPowerKContext } from "@/lib/power-k/types";
import type { TPowerKCommandsListProps } from "./commands-list";
import { ProjectsAppPowerKModalWrapper } from "./wrapper";
import { ShortcutHandler } from "@/lib/power-k/shortcut-handler";
import { PowerKCommandRegistry } from "@/lib/power-k/registry";
const ui = vi.hoisted(() => ({
  command: vi.fn(),
  context: vi.fn(),
  close: vi.fn(),
  retainExit: false,
}));
vi.mock("@nerve/ui", () => ({
  EModalPosition: {},
  EModalWidth: {},
  ModalCore: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) =>
    isOpen || ui.retainExit ? children : null,
  ModalTitle: () => null,
}));
vi.mock("./footer", () => ({ PowerKModalFooter: () => null }));
vi.mock("./header", () => ({
  PowerKModalHeader: ({ searchTerm, onSearchChange }: { searchTerm: string; onSearchChange: (s: string) => void }) => (
    <button onClick={() => onSearchChange("fresh query")}>{searchTerm || "empty"}</button>
  ),
}));
const context = contextOf({
  params: { workspaceSlug: "ws" },
  setShouldShowContextBasedActions: ui.context,
  setActiveCommand: ui.command,
});
const Empty = () => null;
const render = (isOpen: boolean, given: Partial<TPowerKContext> = {}) =>
  draw(
    <ProjectsAppPowerKModalWrapper
      commandsListComponent={Empty}
      context={{ ...context, ...given }}
      isOpen={isOpen}
      onClose={ui.close}
    />
  );
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  ui.retainExit = false;
});
it("a closed host has no delayed reset capable of erasing the newly opened query", async () => {
  await render(false);
  await act(async () => vi.advanceTimersByTimeAsync(50));
  await render(true);
  await act(async () => host.querySelector("button")!.click());
  expect(host.textContent).toBe("fresh query");
  await act(async () => vi.advanceTimersByTimeAsync(200));
  expect(host.textContent).toBe("fresh query");
});
it("closing retires the query and command before an immediate reopen", async () => {
  await render(true);
  await act(async () => host.querySelector("button")!.click());
  await render(false);
  await render(true);
  expect(host.textContent).toBe("empty");
  expect(ui.command).toHaveBeenCalledWith(null);
});
it("a retained closing command cannot execute an action, and reopening enables it again", async () => {
  const action = vi.fn();
  const command: TPowerKCommandConfig = {
    id: "action",
    i18n_title: "action",
    group: "general",
    type: "action",
    action,
    closeOnSelect: false,
    isEnabled: () => true,
    isVisible: () => true,
  };
  const Choices = ({ handleCommandSelect }: TPowerKCommandsListProps) => (
    <button data-testid="action" onClick={() => handleCommandSelect(command)}>
      Execute
    </button>
  );
  const show = (isOpen: boolean) =>
    draw(
      <ProjectsAppPowerKModalWrapper
        commandsListComponent={Choices}
        context={context}
        isOpen={isOpen}
        onClose={ui.close}
      />
    );
  const select = () => click(host.querySelector('[data-testid="action"]') as HTMLButtonElement);
  ui.retainExit = true;
  await show(true);
  await select();
  expect(action).toHaveBeenCalledTimes(1);
  action.mockClear();
  await show(false);
  await select();
  expect(action).not.toHaveBeenCalled();
  await show(true);
  await select();
  expect(action).toHaveBeenCalledTimes(1);
});
it.each(["ctrlKey", "metaKey"] as const)(
  "a closed host retained by its exit animation releases %s+K to the document opener",
  async (modifier) => {
    const reopened = vi.fn();
    const handler = new ShortcutHandler(new PowerKCommandRegistry(), () => context, reopened);
    document.addEventListener("keydown", handler.handleKeyDown);
    try {
      ui.retainExit = true;
      await render(true);
      await render(false);
      await act(async () => {
        host
          .querySelector("button")!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "k", [modifier]: true, bubbles: true, cancelable: true }));
      });
      expect(reopened).toHaveBeenCalledExactlyOnceWith();
      expect(ui.close).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", handler.handleKeyDown);
      handler.destroy();
    }
  }
);
it.each(["ctrlKey", "metaKey"] as const)(
  "closing with %s+K is consumed before the real document shortcut handler",
  async (modifier) => {
    const reopened = vi.fn();
    const handler = new ShortcutHandler(new PowerKCommandRegistry(), () => context, reopened);
    document.addEventListener("keydown", handler.handleKeyDown);
    try {
      await render(true);
      await act(async () => {
        host.querySelector("button")!.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "k",
            [modifier]: true,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      expect(ui.close).toHaveBeenCalledExactlyOnceWith();
      expect(reopened).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", handler.handleKeyDown);
      handler.destroy();
    }
  }
);

it("Escape empties the search first, and closes the palette once it is empty", async () => {
  await render(true);
  await act(async () => host.querySelector("button")!.click());
  await key("Escape", { isComposing: true }, host.querySelector("button"));
  expect(host.textContent).toBe("fresh query");
  await key("Escape", {}, host.querySelector("button"));
  expect([host.textContent, ui.close.mock.calls.length]).toEqual(["empty", 0]);
  await key("Escape", {}, host.querySelector("button"));
  expect(ui.close).toHaveBeenCalledOnce();
});
it("Backspace takes the page's own commands away once the search is empty, and nothing before", async () => {
  await render(true);
  await act(async () => host.querySelector("button")!.click());
  ui.context.mockClear();
  await key("Backspace", {}, host.querySelector("button"));
  expect(ui.context).not.toHaveBeenCalled();
  await key("Escape", {}, host.querySelector("button"));
  await key("Backspace", { isComposing: true }, host.querySelector("button"));
  expect(ui.context).not.toHaveBeenCalled();
  await key("Backspace", {}, host.querySelector("button"));
  expect(ui.context.mock.calls).toEqual([[false]]);
});
it("Backspace on a command's page goes back to the commands, the page's own among them", async () => {
  await render(true, { activeCommand: pageCommandOf("open_project") });
  vi.clearAllMocks();
  await key("Backspace", {}, host.querySelector("button"));
  expect([ui.command.mock.calls, ui.context.mock.calls]).toEqual([[[null]], []]);
});
it.each([true, false])("a pick on a command's page runs, and closes the palette if it says so: %s", async (closes) => {
  const picked = vi.fn();
  const closePalette = vi.fn();
  const activeCommand = { ...pageCommandOf("open_project"), closeOnSelect: closes };
  const Page = ({ handlePick }: TPowerKCommandsListProps) => (
    <button data-testid="pick" onClick={() => handlePick(picked)}>
      Pick
    </button>
  );
  const show = (isOpen: boolean) =>
    draw(
      <ProjectsAppPowerKModalWrapper
        commandsListComponent={Page}
        context={{ ...context, activeCommand, closePalette }}
        isOpen={isOpen}
        onClose={ui.close}
      />
    );
  const pickRow = () => click(host.querySelector<HTMLElement>('[data-testid="pick"]'));
  ui.retainExit = true;
  await show(true);
  await pickRow();
  expect([picked.mock.calls.length, closePalette.mock.calls.length]).toEqual([1, closes ? 1 : 0]);
  await show(false);
  await pickRow();
  expect(picked).toHaveBeenCalledOnce();
});
