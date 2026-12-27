/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readdir, readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";

import { deferred } from "./deferred";

// A route's module in the web app's build, and a hold on it (M8 P5 spec §2.14 item 4; editor-chunks.ts holds the
// editor's chunk alike): a navigation to a route whose module has not loaded waits for it, pending, while the page it
// leaves stays drawn. The app's routes have no loader that asks nerve for anything (their clientLoaders send no
// request; a route's loader waits for its module), so holding the module is what holds the navigation.

/**
 * A route of the build's manifest: its id, its path (a page's whole path; a layout has none, the root an empty one),
 * whether it is its parent's index (the page of "/") and its module's address.
 */
export interface ManifestRoute {
  readonly id: string;
  readonly path?: string;
  readonly index?: boolean;
  readonly module: string;
}

/**
 * Every route of the actual build's route manifest (assets/manifest-*.js, window.__reactRouterManifest), never an
 * assumed file name: the manifest is one, or the build is not the one these stories know and they fail. The whole
 * app's tour checks its table against them (M8 P7c spec §2.10).
 */
export async function manifestRoutes(): Promise<ManifestRoute[]> {
  const assets = new URL("../../web/apps/web/build/client/assets/", import.meta.url);
  const manifests = (await readdir(assets)).filter((file) => /^manifest-[\w-]+\.js$/.test(file));
  expect(manifests, "the build's route manifest").toHaveLength(1);
  const code = await readFile(new URL(manifests[0] ?? "", assets), "utf8");
  const assignment = "window.__reactRouterManifest=";
  expect(code.startsWith(assignment), "the manifest's form").toBe(true);
  const { routes } = JSON.parse(code.slice(assignment.length).replace(/;\s*$/, "")) as {
    routes: Record<string, ManifestRoute>;
  };
  return Object.values(routes);
}

/** The address of the module of the route of path, in the build's manifest (manifestRoutes), where it is one route. */
async function routeModule(path: string): Promise<string> {
  const matching = (await manifestRoutes()).filter((route) => route.path === path);
  expect(
    matching.map((route) => route.id),
    `the build's routes of path ${path}`
  ).toHaveLength(1);
  return matching[0]?.module ?? "";
}

/**
 * Holds page's request of the module of the route of path (routeModule) from now on, until release is called: held
 * lists the addresses of the requests held, so that a story waits until the navigation is pending before it lets
 * anything else through.
 */
export async function holdRouteModule(page: Page, path: string) {
  const module = await routeModule(path);
  const released = deferred();
  const held: string[] = [];
  await page.route(
    (url) => url.pathname === module,
    async (route) => {
      held.push(route.request().url());
      await released.promise;
      await route.fallback();
    }
  );
  return { module, held, release: released.resolve };
}

/**
 * Has nerve answer 500 to page's requests of the module of the route of path (routeModule) from now on, until mend is
 * called: the file of a page that cannot be had, though the rest can.
 */
export async function failRouteModule(page: Page, path: string): Promise<{ mend: () => Promise<void> }> {
  const module = await routeModule(path);
  const matches = (url: URL) => url.pathname === module;
  await page.route(matches, (route) => route.fulfill({ status: 500, body: "" }));
  return { mend: () => page.unroute(matches) };
}
