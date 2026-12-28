/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createRoutesStub } from "react-router";
import { runInAction } from "mobx";
import { draw, settle } from "@/lib/fake-dom";
import { pageTab } from "@/store/fake-page-tab";
import type { Caller } from "@/store/user/fake-permissions";

/** A route of React Router's stub, whose component gets the route's props as a route module's does. */
export type StubRoute = Parameters<typeof createRoutesStub>[0][number];

/**
 * A caller of acme and web at a page of web's settings, at its own route: its stores are the tab's real ones, but the
 * address the router store holds names no project, so that a page reads its project from its route. held gives the
 * stores what the settings' shell has read before the page is there.
 */
export async function openSettings(
  { workspaceRole, projectRole }: Caller,
  route: string,
  Component: StubRoute["Component"],
  held?: (tab: Awaited<ReturnType<typeof pageTab>>) => Promise<unknown>
) {
  const tab = await pageTab({ workspaceRole, projectRole });
  await held?.(tab);
  runInAction(() => tab.app.router.setQuery({ workspaceSlug: tab.acme.slug }));
  document.title = "";
  const Routes = createRoutesStub([{ path: `/:workspaceSlug/settings/projects/:projectId/${route}`, Component }]);
  await draw(<Routes initialEntries={[`/${tab.acme.slug}/settings/projects/${tab.web.id}/${route}`]} />, tab.app);
  await settle();
  return tab;
}
/** What the page says to one who may not see it; the title of its tab says so too. */
export const REFUSED = "not_authorized_to_view";
