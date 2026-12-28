/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

declare global {
  interface Window {
    /** The build's routes, which React Router reads: index.html loads it before anything else. */
    __reactRouterManifest?: { version: string };
  }
}

// Error signatures of a file of the app that the browser did not get: an open tab's, once a deploy removed the hashed
// assets it still references; or any, once the network or the server fails.
export const STALE_ASSET_ERROR_SIGNATURES = [
  "Failed to fetch dynamically imported module", // Chromium
  "error loading dynamically imported module", // Firefox
  "Importing a module script failed", // Safari
  "Unable to preload CSS", // Vite preload helper
];

export const isStaleAssetErrorMessage = (message: string): boolean =>
  STALE_ASSET_ERROR_SIGNATURES.some((signature) => message.includes(signature));

/** The name the build has React Router give the error of a route's file, and throw it (route-file-failure.ts). */
export const ROUTE_FILE_ERROR = "RouteFileError";

/**
 * Whether the error is of a route's file: it is said in place of the page the person goes to, and that page is loaded
 * again. The window's listeners leave it: a load of theirs would be of the page they leave.
 */
export const isRouteFileError = (error: unknown): boolean => error instanceof Error && error.name === ROUTE_FILE_ERROR;

export const isStaleAssetError = (error: unknown): boolean =>
  isRouteFileError(error) || isStaleAssetErrorMessage(error instanceof Error ? error.message : String(error ?? ""));

// The tab loads itself again for a missing file once for each build, by the build it did so on: a deploy gives it
// another. The same build again has the same files, so what it still does not get is for the person to retry, however
// long it took to fail. Shared by the window's listeners (entry.client.tsx) and the page shown in place of the one
// whose file is missing (app/error/unloaded.tsx), so that the paths to one failure share the one reload.
const STALE_ASSET_RELOAD_KEY = "__nerve_chunk_reload";
const build = () => String(window.__reactRouterManifest?.version);

let isReloading = false;

/** Whether the tab loads itself again for a file it did not get: it does already, or has not yet, and is online. */
export const reloadsForStaleAsset = (): boolean => {
  if (isReloading) return true;
  if (!navigator.onLine) return false;
  try {
    return sessionStorage.getItem(STALE_ASSET_RELOAD_KEY) !== build();
  } catch {
    // No storage, nothing to know the second time by: never by itself.
    return false;
  }
};

/** Loads the tab again for a file it did not get, unless it does not (reloadsForStaleAsset) or does already. */
export const recoverFromStaleAsset = (): void => {
  if (isReloading || !reloadsForStaleAsset()) return;
  try {
    sessionStorage.setItem(STALE_ASSET_RELOAD_KEY, build());
  } catch {
    return;
  }
  isReloading = true;
  window.location.reload();
};
