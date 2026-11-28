// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { observer } from "mobx-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cycle, Favorite, Module, Workspace } from "@nerve/api-client";
import type { TPowerKCommandConfig, TPowerKContext } from "@/components/power-k/core/types";
import { listedCycles } from "@/components/cycles/fake-cycle-lists";
import { listedModules } from "@/components/modules/fake-module-lists";
import { json, noContent } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { signedIn } from "@/lib/auth/fake-tab";
import { toasts } from "@/lib/fake-toast";
import { at, favoriteOfTarget, favoritesTab, listOf, loadFavorites } from "@/store/favorites/fake-favorites";
import { rowOf } from "@/store/planning/fake-cycles";
import { moduleRowOf } from "@/store/planning/fake-modules";
import { cycleOf, moduleOf } from "@/store/project/fake-projects";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { useFavoriteCommand } from "./use-favorite-command";

// The palette's command of the favorite of the cycle or the module whose page it is on (M7/P7 spec 2.5, R9): offered as
// the target's star is, in the route's workspace to its admins and members once their favorites there are held, of a
// target the store gives that is not archived, whatever the caller's role in the project; shift+f runs it; its title
// says whether it adds the favorite or removes it, as the list holds it now; it waits, offered but not enabled, while
// nerve has not answered. The caller's permissions are the store's own (fake-permissions.ts), his favorites a real
// store over a fake nerve; the cycles and the modules stand-in stores (fake-cycle-lists.ts, fake-module-lists.ts).

const held = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  permissions: undefined as IUserPermissionStore | undefined,
  workspace: undefined as Workspace | undefined,
  tab: undefined as unknown as ReturnType<typeof import("@/store/favorites/fake-favorites").favoritesTab>,
  cycles: undefined as unknown as ReturnType<typeof import("@/components/cycles/fake-cycle-lists").listedCycles>,
  modules: undefined as unknown as ReturnType<typeof import("@/components/modules/fake-module-lists").listedModules>,
  command: undefined as TPowerKCommandConfig | undefined,
}));
vi.mock("react-router", () => ({ useParams: () => held.params }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => held.permissions }));
vi.mock("@/hooks/store/use-workspace", () => ({
  useWorkspace: () => ({
    getWorkspaceBySlug: (slug: string) => (slug === held.workspace?.slug ? held.workspace : null),
  }),
}));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.tab.store }));
vi.mock("@/hooks/store/use-cycles", () => ({ useCycles: () => held.cycles }));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => held.modules }));

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const ctx = {
  params: {},
  activeCommand: null,
  activeContext: "cycle",
  shouldShowContextBasedActions: true,
  setShouldShowContextBasedActions: () => {},
  navigate: () => {},
  closePalette: () => {},
  setActiveCommand: () => {},
  setActivePage: () => {},
} satisfies TPowerKContext;

beforeEach(() => {
  vi.useFakeTimers();
  signedIn();
  toasts.length = 0;
  window.localStorage.clear();
  held.tab = favoritesTab();
  held.cycles = listedCycles();
  held.modules = listedModules();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

type Kind = "cycle" | "module";
const Command = observer(function Command({ kind, entityId }: { kind: Kind; entityId: string | undefined }) {
  held.command = useFavoriteCommand(kind, entityId);
  return null;
});

/**
 * The caller of a role in acme and in web, his favorites in acme held as favorites, or not read, on the page of web's
 * cycle or module Sprint (as fields say of it), which the store holds.
 */
async function onPage(
  kind: Kind,
  caller: Caller,
  { favorites = [] as Favorite[], listHeld = true, fields = {} as Partial<Cycle & Module> } = {}
) {
  const { permissions, acme, web } = await callerInWeb(caller.workspaceRole, caller.projectRole);
  Object.assign(held, { permissions, workspace: acme });
  if (listHeld) await loadFavorites(held.tab.nerve, held.tab.store, favorites);
  const target =
    kind === "cycle"
      ? cycleOf(web, "Sprint", fields as Partial<Cycle>)
      : moduleOf(web, "Sprint", fields as Partial<Module>);
  if (kind === "cycle") held.cycles.show(target.archived_at ? "archive" : "cycles", web.id, [rowOf(target as Cycle)]);
  else held.modules.show(target.archived_at ? "archive" : "modules", web.id, [moduleRowOf(target as Module)]);
  held.params = { workspaceSlug: acme.slug, projectId: web.id, [`${kind}Id`]: target.id };
  await act(async () => root.render(<Command kind={kind} entityId={target.id} />));
  return target;
}

/** Whether the palette shows the command, and lets it run. */
const offered = () => [held.command?.isVisible(ctx), held.command?.isEnabled(ctx)];
const title = () => held.command?.i18n_title;
/** The palette runs the command, as it does once chosen or by its shortcut. */
const run = () =>
  act(async () => {
    if (held.command?.type !== "action") throw new Error("no action");
    await held.command.action(ctx);
  });
/** The k-th request, once the command sent it: its method, its path and its body. */
async function request(k: number) {
  await until(() => held.tab.nerve.calls.length > k, `request ${k}`);
  const { method, path, body } = held.tab.nerve.calls[k]!;
  return [method, path, body];
}
const answer = (k: number, response: Response) =>
  act(async () => {
    held.tab.nerve.calls[k]!.answer(response);
    await vi.advanceTimersByTimeAsync(50);
  });

describe.each<Kind>(["cycle", "module"])("the palette's favorite command of a %s's page", (kind) => {
  it.each<Caller & { shown: boolean }>([
    { ...its.admin, shown: true },
    { ...its.member, shown: true },
    { ...its.memberAdmin, shown: true },
    { ...its.guestAdmin, shown: true },
    { who: "its guest who is the workspace's member", workspaceRole: 15, projectRole: 5, shown: true },
    { ...its.guest, shown: false },
  ])("is offered to $who when he is the workspace's admin or member", async (caller) => {
    await onPage(kind, caller);
    expect(offered()).toEqual([caller.shown, caller.shown]);
  });

  it("is offered of no archived one, even to its admin", async () => {
    await onPage(kind, its.admin, { fields: { archived_at: "2026-11-02T09:00:00Z" } });
    expect(offered()).toEqual([false, false]);
  });

  it("is offered before the caller's favorites in the workspace are held to no one", async () => {
    await onPage(kind, its.admin, { listHeld: false });
    expect(offered()).toEqual([false, false]);
  });

  it("is offered on no other page, of no target the store gives", async () => {
    await onPage(kind, its.admin);
    await act(async () => root.render(<Command kind={kind} entityId={undefined} />));
    expect(offered()).toEqual([false, false]);
    await act(async () => root.render(<Command kind={kind} entityId="gone" />));
    expect(offered()).toEqual([false, false]);
  });

  it("is the page's favorite's, run by shift+f", async () => {
    await onPage(kind, its.member);
    expect(held.command).toMatchObject({
      id: `toggle_${kind}_favorite`,
      group: "contextual",
      contextType: kind,
      type: "action",
      modifierShortcut: "shift+f",
      closeOnSelect: true,
    });
  });

  it("adds the favorite, waiting while nerve has not answered, then offers its removal, which it sends", async () => {
    const target = await onPage(kind, its.member);
    const added = favoriteOfTarget(kind, target.id, target.project_id);
    expect(title()).toBe(`power_k.contextual_actions.${kind}.add_to_favorites`);
    await run();
    expect(await request(1)).toEqual(["POST", listOf({ slug: "acme" }), { entity_type: kind, entity_id: target.id }]);
    expect(offered()).toEqual([true, false]);
    await answer(1, json(201, added));
    expect(offered()).toEqual([true, true]);
    expect(title()).toBe(`power_k.contextual_actions.${kind}.remove_from_favorites`);
    await run();
    expect(await request(2)).toEqual(["DELETE", at(added), undefined]);
    expect(offered()).toEqual([true, false]);
    await answer(2, noContent());
    expect(title()).toBe(`power_k.contextual_actions.${kind}.add_to_favorites`);
    expect(toasts.map(({ message }) => message)).toEqual([
      "favorite_created_successfully",
      "favorite_removed_successfully",
    ]);
  });

  it("offers the removal of a favorite the caller's list holds", async () => {
    const sprint = kind === "cycle" ? "c-WEB-Sprint" : "m-WEB-Sprint";
    await onPage(kind, its.member, { favorites: [favoriteOfTarget(kind, sprint, "p-web")] });
    expect(title()).toBe(`power_k.contextual_actions.${kind}.remove_from_favorites`);
    expect(offered()).toEqual([true, true]);
  });
});
