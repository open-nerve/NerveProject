/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { initPromise } from "@nerve/i18n";
import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";

import polyfills from "@/lib/polyfills";
import { startTabSession, tokenManager } from "@/lib/auth/api-client";
import { captureRequest, retainRequest } from "@/lib/connection-request";
import {
  isRouteFileError,
  isStaleAssetError,
  isStaleAssetErrorMessage,
  recoverFromStaleAsset,
} from "@/lib/stale-asset-error";

void polyfills;
captureRequest();
tokenManager.subscribe(() => {
  const { status, loginId } = tokenManager.state;
  if (status === "signed-in" || status === "signed-out") retainRequest(loginId);
});

// The session of the tab, before app/layout.tsx is loaded, whose stores are that session's (store-provider.tsx). Neither
// this file nor root.tsx, which runs before it, may bring the stores' provider in: it makes the first of them at once.
startTabSession();

// Production-only: in dev these errors come from the dev server itself (restarts,
// stale optimized deps) and auto-reloading would mask them.
if (import.meta.env.PROD) {
  window.addEventListener("vite:preloadError", ({ payload }) => {
    // React Router names the error of a route's file as it gets it, which is after this event and before a timer
    setTimeout(() => {
      if (!isRouteFileError(payload)) recoverFromStaleAsset();
    });
  });

  window.addEventListener("error", (event) => {
    if (isStaleAssetErrorMessage(event.message || "")) recoverFromStaleAsset();
  });

  window.addEventListener("unhandledrejection", ({ reason }) => {
    if (isStaleAssetError(reason) && !isRouteFileError(reason)) recoverFromStaleAsset();
  });
}

// Initialize i18n before hydrating (the remix-i18next pattern for React
// Router: await init, then hydrateRoot). Hydrating before the instance is
// ready would make the first client render diverge from the prerendered
// shell, and React 19 leaves DOM it could not adopt in place instead of
// clearing it.
void initPromise
  .catch(() => {})
  .then(() => {
    startTransition(() => {
      hydrateRoot(
        document,
        <StrictMode>
          <HydratedRouter />
        </StrictMode>
      );
      // From here on what fails is the app's to say. It draws after this, over the page as nerve gave it.
      window.__nerveStart?.abort();
    });
    return;
  });
