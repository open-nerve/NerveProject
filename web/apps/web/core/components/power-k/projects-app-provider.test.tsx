// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createContext, useContext } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { ProjectsAppPowerKProvider } from "./projects-app-provider";
import { PowerKStore } from "@/store/power-k.store";

const ui = vi.hoisted(() => ({ toggle: vi.fn(), navigate: vi.fn() }));
type Params = { workspaceSlug?: string; projectId?: string; workItem?: string };
const ParamsContext = createContext<Params>({});
const PowerKContext = createContext<PowerKStore | undefined>(undefined);
vi.mock("react-router", () => ({ useParams: () => useContext(ParamsContext), useNavigate: () => ui.navigate }));
vi.mock("@/hooks/store/use-issue-detail", () => ({
  useIssueDetail: () => ({
    issue: {
      getIssueById: () => undefined,
      getIssueIdByIdentifier: () => undefined,
    },
  }),
}));
vi.mock("@/hooks/store/use-power-k", () => ({
  usePowerK: () =>
    useContext(PowerKContext) ?? {
      activeContext: "global",
      isPowerKModalOpen: false,
      togglePowerKModal: ui.toggle,
    },
}));
vi.mock("./config/registered-commands", () => ({ RegisteredCommands: () => null }));
vi.mock("./global-shortcuts", () => ({ GlobalShortcutsProvider: () => <span data-shortcuts /> }));
vi.mock("./ui/modal/commands-list", () => ({ ProjectsAppPowerKCommandsList: () => null }));
vi.mock("./ui/modal/wrapper", () => ({ ProjectsAppPowerKModalWrapper: () => <span data-palette /> }));
beforeEach(() => {
  vi.clearAllMocks();
});
const render = (params: Params, powerK?: PowerKStore) =>
  draw(
    <PowerKContext.Provider value={powerK}>
      <ParamsContext.Provider value={params}>
        <ProjectsAppPowerKProvider />
      </ParamsContext.Provider>
    </PowerKContext.Provider>
  );

it("personal settings has its palette and shortcuts, of no workspace, and closes the palette as it goes", async () => {
  await render({});
  expect(host.querySelector("[data-shortcuts]")).not.toBeNull();
  expect(host.querySelector("[data-palette]")).not.toBeNull();
  await draw(null);
  expect(ui.toggle).toHaveBeenLastCalledWith(false);
});

it.each([
  [
    { workspaceSlug: "ws", projectId: "A" },
    { workspaceSlug: "ws", projectId: "B" },
  ],
  [
    { workspaceSlug: "ws", workItem: "A-1" },
    { workspaceSlug: "ws", workItem: "A-2" },
  ],
  [
    { workspaceSlug: "ws", workItem: "A-1" },
    { workspaceSlug: "ws", projectId: "A" },
  ],
])("route scope changes retire the real palette state and Back cannot reopen it: %j", async (first, next) => {
  const powerK = new PowerKStore();
  await render(first, powerK);
  await act(async () => powerK.togglePowerKModal(true));
  await render({ ...first }, powerK);
  expect(powerK.isPowerKModalOpen).toBe(true);
  await render(next, powerK);
  expect(powerK.isPowerKModalOpen).toBe(false);
  await render(first, powerK);
  expect(powerK.isPowerKModalOpen).toBe(false);
});
