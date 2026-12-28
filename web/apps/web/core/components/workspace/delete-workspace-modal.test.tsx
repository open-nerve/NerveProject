// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { switchAccount } from "@/lib/auth/fake-tab";
import { FakeNerve, noContent, problem } from "@/lib/auth/fake-nerve";
import { draw, get, key, press, settle, takeDown, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { DeleteWorkspaceModal } from "./delete-workspace-modal";

// What the deletion of a workspace sends and does on the page (M3 design 7.1, 9.5): the dialog, its form and the stores
// are real, over a fake nerve; the test types and presses as a person would.

const acme = workspaceOf("acme", { name: "Acme" });
const WORDS = "workspace_settings.settings.general.delete_modal";
const SETTINGS = "/acme/settings";
const onClose = vi.fn();
let nerve: FakeNerve, app: RootStore, address: string;
function Address() {
  address = useLocation().pathname;
  return null;
}
beforeEach(async () => {
  vi.useFakeTimers();
  onClose.mockClear();
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  nerve.calls.length = 0;
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

const show = async (isOpen = true) => {
  await draw(
    <MemoryRouter initialEntries={[SETTINGS]}>
      <Address />
      <DeleteWorkspaceModal isOpen={isOpen} workspace={acme} onClose={onClose} />
    </MemoryRouter>,
    app
  );
  await settle();
};
const field = (which: "workspaceName" | "confirmDelete") =>
  document.querySelector<HTMLInputElement>(`input[name="${which}"]`)!;
/** Types name and words into the two inputs, and submits the form as Enter in it does. */
async function confirm(name: string, words = `${WORDS}.confirmation`) {
  await show();
  await type(field("workspaceName"), name);
  await type(field("confirmDelete"), words);
  await act(async () => field("confirmDelete").form!.requestSubmit());
  await settle();
}
const answer = async (response: Response) => {
  await act(async () => nerve.calls[0]!.answer(response));
  await settle();
};

describe("DeleteWorkspaceModal", () => {
  it("empties once it has gone, and never what is typed into it once it is open again", async () => {
    await show();
    await type(field("workspaceName"), "Ac");
    await press("cancel");
    expect(onClose).toHaveBeenCalledTimes(1);
    await show(false);
    await show();
    await type(field("workspaceName"), "Acme");
    await settle(1_000);
    expect(field("workspaceName").value).toBe("Acme");
    await press("cancel");
    await show(false);
    await settle(1_000);
    await show();
    expect(field("workspaceName").value).toBe("");
  });

  it("deletes the workspace once its name and the words are typed, then lands at the root and says so", async () => {
    await confirm("Acme");
    expect(nerve.calls).toMatchObject([{ method: "DELETE", path: "/api/v0/workspaces/acme" }]);
    expect([onClose.mock.calls.length, address, toasts]).toEqual([0, SETTINGS, []]);
    await answer(noContent());
    expect([onClose.mock.calls.length, address]).toEqual([1, "/"]);
    expect(toasts).toEqual([{ type: "success", title: `${WORDS}.success_title`, message: `${WORDS}.success_message` }]);
    expect(app.workspaceRoot.getWorkspaceBySlug("acme")).toBeNull();
  });

  it.each([
    { typed: "another name", name: "Acme Corp", words: undefined },
    { typed: "other words", name: "Acme", words: "delete it" },
  ])("deletes nothing when the form has $typed, and offers no deletion", async ({ name, words }) => {
    await confirm(name, words);
    expect((get("button", "confirm") as HTMLButtonElement).disabled).toBe(true);
    expect([nerve.calls, onClose.mock.calls, address, toasts]).toEqual([[], [], SETTINGS, []]);
  });

  it("cannot be dismissed while the deletion is out; shows nerve's reason when it refuses, and stays", async () => {
    await confirm("Acme");
    expect((get("button", "cancel") as HTMLButtonElement).disabled).toBe(true);
    await press("deleting");
    await key("Escape");
    expect(onClose).not.toHaveBeenCalled();
    await answer(problem(403, "forbidden"));
    expect(nerve.calls, "sent once, nor again once answered").toHaveLength(1);
    expect([onClose.mock.calls, address]).toEqual([[], SETTINGS]);
    expect(toasts).toEqual([{ type: "error", title: `${WORDS}.error_title`, message: "errors.forbidden" }]);
    await key("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    { settles: "is answered", response: noContent },
    { settles: "is refused", response: () => problem(403, "forbidden") },
  ])(
    "neither moves nor speaks when the deletion $settles after another tab moved this one to another account",
    async ({ response }) => {
      await confirm("Acme");
      await act(async () => switchAccount());
      await answer(response());
      expect([onClose.mock.calls, address, toasts]).toEqual([[], SETTINGS, []]);
    }
  );
});
