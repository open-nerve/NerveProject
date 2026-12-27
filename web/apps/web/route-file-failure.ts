/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Plugin } from "vite";
import { ROUTE_FILE_ERROR } from "./core/lib/stale-asset-error";

/** React Router's module that loads the file of a route's page (loadRouteModule), in either of its builds. */
const LOADER = /\/react-router\/dist\/\w+\/lib\/dom\/ssr\/routeModules\.js$/;
/** What it does once the file cannot be had: loads the page again, each time, with no end, and tells nobody. */
const RELOAD = /window\.location\.reload\(\);\s*return new Promise\(\(\) => \{\}\);/;

const THROW = `throw Object.assign(error, { name: "${ROUTE_FILE_ERROR}" });`;

/** The loader's code, its failure thrown instead, by its name: the root's ErrorBoundary is given it, at the page asked for. */
export function throwing(code: string): string {
  if (!RELOAD.test(code)) throw new Error("React Router's loadRouteModule reloads the page no more, or otherwise");
  return code.replace(RELOAD, THROW);
}

/**
 * Has the build's React Router leave a page whose file cannot be had to the app, which loads it again once at most and
 * then says so (core/lib/stale-asset-error.ts). React Router has no setting for it. The build fails once a new version of
 * it no longer has what this changes.
 */
export function routeFileFailure(): Plugin {
  let changed = false;
  return {
    name: "nerve:route-file-failure",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    buildStart() {
      changed = false;
    },
    transform: {
      filter: { id: LOADER },
      handler(code) {
        changed = true;
        return { code: throwing(code), map: null };
      },
    },
    buildEnd(error) {
      if (!error && !changed) this.error("React Router's loadRouteModule is not where this plugin looks for it");
    },
  };
}
