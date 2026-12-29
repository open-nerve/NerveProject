// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { WhereaboutsContext } from "@/components/common/dialogs-of-place";
import { useUnsentForm } from "@/components/common/leave-guard";
import { draw, host } from "@/lib/fake-dom";
import { CommandPaletteStore } from "@/store/command-palette.store";
import { ProjectLevelModals } from "./project-level";

// The project's dialogs' host (P5a spec 2.6): their open flags are the command palette store's, which outlives the
// project, so the host closes them as it goes. Each dialog is a stand-in that shows whether it is open, and where, with
// a form in which something is written where the test says so.
const palette = vi.hoisted(() => ({ store: undefined as CommandPaletteStore | undefined, written: "" }));
type Dialog = { isOpen: boolean; projectId: string };
function Form({ of }: { of: string }) {
  useUnsentForm(of === palette.written);
  return <p>{of}</p>;
}
const shown = ({ isOpen, projectId }: Dialog, what: string) => isOpen && <Form of={`${what} of ${projectId}`} />;
vi.mock("@/hooks/store/use-command-palette", () => ({ useCommandPalette: () => palette.store }));
vi.mock("@/components/cycles/modal", () => ({ CycleCreateUpdateModal: (props: Dialog) => shown(props, "cycle") }));
vi.mock("@/components/modules/modal", () => ({ CreateUpdateModuleModal: (props: Dialog) => shown(props, "module") }));
vi.mock("@/components/views/modal", () => ({
  CreateUpdateViewModal: ({ isOpen, container }: { isOpen: boolean; container: { projectId: string } }) =>
    shown({ isOpen, projectId: container.projectId }, "view"),
}));

beforeEach(() => {
  palette.store = new CommandPaletteStore();
  palette.written = "";
});
const IN_PROJECTS = { isSettings: false, isOnTheWay: false };
const IN_SETTINGS = { isSettings: true, isOnTheWay: false };
const render = (projectId: string | null, isSettings = false) =>
  draw(
    <WhereaboutsContext.Provider value={isSettings ? IN_SETTINGS : IN_PROJECTS}>
      <ProjectLevelModals workspaceSlug="ws" projectId={projectId ?? undefined} />
    </WhereaboutsContext.Provider>
  );
const openAll = () =>
  act(async () => {
    palette.store!.toggleCreateCycleModal(true);
    palette.store!.toggleCreateModuleModal(true);
    palette.store!.toggleCreateViewModal(true);
  });
const flags = () => [
  palette.store!.isCreateCycleModalOpen,
  palette.store!.isCreateModuleModalOpen,
  palette.store!.isCreateViewModalOpen,
];

it("keeps its dialogs open while its project stays", async () => {
  await render("A");
  await openAll();
  await render("A");
  expect(host.textContent).toBe("cycle of Amodule of Aview of A");
  expect(flags()).toEqual([true, true, true]);
});

it.each([
  { place: "another project", project: "B", isSettings: false },
  { place: "its project's settings", project: "A", isSettings: true },
])("closes the three dialogs as the user arrives at $place, and opens none of them there", async (arrival) => {
  await render("A");
  await openAll();
  await render(arrival.project, arrival.isSettings);
  expect(flags()).toEqual([false, false, false]);
  expect(host.textContent).toBe("");
});

it("closes them as it goes with no project's host after it", async () => {
  await render("A");
  await openAll();
  await render(null);
  expect(flags()).toEqual([false, false, false]);
  // a Back to the project opens none of them again
  await render("A");
  expect(host.textContent).toBe("");
});

it("opens the others in the project the user is in while one that is written in stays its own project's", async () => {
  await render("A");
  palette.written = "cycle of A";
  await act(async () => palette.store!.toggleCreateCycleModal(true));
  await render("B");
  await act(async () => {
    palette.store!.toggleCreateModuleModal(true);
    palette.store!.toggleCreateViewModal(true);
  });
  expect(host.textContent).toBe("cycle of Amodule of Bview of B");
});

it.each(["cycle", "module", "view"])(
  "keeps a new %s that is written in as its own project's, until it closes",
  async (what) => {
    await render("A");
    palette.written = `${what} of A`;
    await openAll();
    await render(null, true);
    expect(host.textContent).toContain(`${what} of A`);
    await render("B");
    expect(host.textContent).toContain(`${what} of A`);
    await act(async () => {
      palette.store!.toggleCreateCycleModal(false);
      palette.store!.toggleCreateModuleModal(false);
      palette.store!.toggleCreateViewModal(false);
    });
    // the next ones are of the project he is in
    await openAll();
    expect(host.textContent).toBe("cycle of Bmodule of Bview of B");
  }
);
