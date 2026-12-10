/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useContext, useSyncExternalStore } from "react";
import {
  UNSAFE_DataRouterContext,
  type DataRouteObject,
  type Location,
  type Navigation,
  type RouterState,
} from "react-router";

// The data router a page is drawn under, as it is now rather than as the page last drew it (M8 P5 spec §2.11, R8). A
// page that moves the address on its own once an answer comes (the intake page's first row and its leave, the
// webhook's deletion) asks the router, never the window: under a data router the router is the address's source (it
// writes a push or a replace into the window as it completes it; it starts a POP from the popstate it listens to,
// before any of the page's effects run), and it sees what neither the window nor the page's drawing does, a navigation
// still pending (a link to a route whose loader or module is not in yet), whose place the page's replace would take.
// The one reader of react-router's UNSAFE_DataRouterContext (8.3.0, pinned in the workspace's catalog: a new version
// is checked here first): the app's HydratedRouter draws the same RouterProvider through the bare "react-router".
// Outside a data router the hooks throw, as useNavigation does. The router's location has its basename in its
// pathname, useLocation()'s has not (react-router's stripBasename): the app's basename is "/", the two the same; a
// basename would change what settledAt and the deletion's match compare. The router's routes are the app's whole route
// table (ssr: false, no lazy discovery), which tells a workspace's page from another (M8 P5 spec §2.13).

/**
 * Whether no navigation is pending: the router at rest on its location. The one test of it, settledAt's and the
 * webhook deletion's (M8 P5 spec §2.11).
 */
export function idle(state: RouterState): boolean {
  return state.navigation.state === "idle";
}

/**
 * Whether the router is now at rest on the address the page drew (drawn, its useLocation()'s path and query): no
 * navigation pending, and its location the one drawn. Else the user is going, or went, elsewhere (a link pending, Back,
 * a push the page draws next), and the page's replace would take his navigation's place: cancel it while pending,
 * overwrite the entry he went to once done.
 */
export function settledAt(state: RouterState, drawn: Pick<Location, "pathname" | "search">): boolean {
  return idle(state) && state.location.pathname === drawn.pathname && state.location.search === drawn.search;
}

/** The data router the component is drawn under; outside one, hook throws. */
function useDataRouter(hook: string) {
  const context = useContext(UNSAFE_DataRouterContext);
  if (context === null) throw new Error(`${hook} must be used within a data router (M8 P5 spec §2.11)`);
  return context.router;
}

/**
 * The router's state as it is when called, for what runs once an answer comes (a callback, the closure of an earlier
 * render): read then, not as the component last drew it. It does not subscribe: the component is not drawn again as
 * the router moves.
 */
export function useRouterNow(): () => RouterState {
  const router = useDataRouter("useRouterNow");
  return useCallback(() => router.state, [router]);
}

/**
 * What of the router matters to a page's own replace, as it changes (subscribed): its location while it is idle, else
 * the navigation pending, each the router's own object, which it makes anew as a navigation starts, completes or is
 * replaced by another, and keeps through a fetcher's or a revalidation's update. So the component is drawn again, and
 * an effect that lists it runs again, at each change that matters, the router back on the address drawn by the same
 * entry and action included (a POP after a POP, the location drawn the same object then). The router notifies as it
 * updates, the draw is synchronous (useSyncExternalStore), and an effect that lists it runs once that draw is
 * committed: never navigate in the router's callback, before it has reset its pending action (react-router's
 * completeNavigation), where a replace can be lost.
 */
export function useRouterChange(): Location | Navigation {
  const router = useDataRouter("useRouterChange");
  const snapshot = useCallback(() => {
    const state = router.state;
    return idle(state) ? state.location : state.navigation;
  }, [router]);
  return useSyncExternalStore(router.subscribe, snapshot);
}

/**
 * The app's routes, as the router matches an address against them: what tells, after a sign-in, whether a next_path
 * is a workspace's page (workspaceSlugIn, M8 P5 spec §2.13). They do not change: the component is not drawn again.
 */
export function useRouteTable(): DataRouteObject[] {
  return useDataRouter("useRouteTable").routes;
}
