/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isRouteFileError, isStaleAssetError } from "./core/lib/stale-asset-error";
import { throwing } from "./route-file-failure";

// The build's change to React Router's loader of a route's file, on the loader of the version installed.
const loader = join(
  dirname(createRequire(import.meta.url).resolve("react-router/package.json")),
  "dist/production/lib/dom/ssr/routeModules.js"
);

type Load = (route: { id: string; module: string }, cache: Record<string, unknown>) => Promise<unknown>;
const load = async (code: string): Promise<Load> => {
  const { loadRouteModule } = (await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(code)}`)) as {
    loadRouteModule: Load;
  };
  return loadRouteModule;
};

describe("a route's file that cannot be had", () => {
  it("fails the page with why, and does not load the page again", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const loadRouteModule = await load(throwing(readFileSync(loader, "utf8")));
    const gone = { id: "page", module: "data:text/javascript,throw new Error('gone')" };
    const error = await loadRouteModule(gone, {}).catch((thrown: unknown) => thrown);
    expect(error).toMatchObject({ message: "gone" });
    expect([isRouteFileError(error), isStaleAssetError(error)]).toEqual([true, true]);
    expect(reload).not.toHaveBeenCalled();
    const there = { id: "page", module: "data:text/javascript,export default 1" };
    expect(await loadRouteModule(there, {})).toMatchObject({ default: 1 });
  });

  it("fails the build once React Router's loader is another", () => {
    expect(() => throwing("async function loadRouteModule() {}")).toThrow("loadRouteModule");
  });
});
