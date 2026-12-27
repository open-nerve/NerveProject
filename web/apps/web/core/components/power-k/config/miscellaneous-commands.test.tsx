// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { observer } from "mobx-react";
import { expect, it, onTestFinished, vi } from "vitest";
import { PowerKStore } from "@/store/power-k.store";
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
import { usePowerKMiscellaneousCommands } from "./miscellaneous-commands";

const powerK = vi.hoisted(() => ({ store: undefined as PowerKStore | undefined }));
vi.mock("@/hooks/store/use-power-k", () => ({ usePowerK: () => powerK.store }));
vi.mock("@/hooks/store/use-app-theme", () => ({ useAppTheme: () => ({ toggleSidebar: () => {} }) }));
vi.mock("@/hooks/use-copy-link", () => ({ useCopyLink: () => async () => {} }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

it("the search command is / and is there only where the page has a search box; the browser keeps its find", async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const store = (powerK.store = new PowerKStore());
  let commands: TPowerKCommandConfig[] = [];
  const Host = observer(function Host() {
    commands = usePowerKMiscellaneousCommands(true);
    return null;
  });
  const root = createRoot(document.createElement("div"));
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () => root.render(<Host />));
  const search = () => commands.find(({ id }) => id === "focus_top_nav_search")!;
  const visible = () => search().isVisible({} as never);

  expect(commands.map(({ modifierShortcut }) => modifierShortcut)).not.toContain("cmd+f");
  expect(search()).toMatchObject({ shortcut: "/", isShortcutOnly: true });
  expect(visible()).toBe(false);
  const open = vi.fn();
  await act(async () => store.setOpenTopNavSearch(open));
  expect(visible()).toBe(true);
  const command = search();
  if (command.type === "action") command.action({} as never);
  expect(open).toHaveBeenCalledOnce();
  await act(async () => store.setOpenTopNavSearch(null));
  expect(visible()).toBe(false);
});
