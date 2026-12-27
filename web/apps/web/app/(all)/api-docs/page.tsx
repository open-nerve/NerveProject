/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router";
import type { paths } from "@nerve/api-client";
import { SITE_NAME } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { PageHead } from "@/components/core/page-title";
import type { Route } from "./+types/page";

// The API documentation page (M8 P3b spec §2.9, R8): in the app shell, outside any AuthenticationWrapper, so that it
// opens signed out as well as signed in. The page reads no session and keeps nothing in the browser: it fetches the
// public document by fetch alone, not by the generated client, which carries the session's token, and without
// credentials, then hands it to the renderer, which comes in a chunk of its own once the page's head is shown.

const ApiDocument = lazy(() => import("./renderer"));

/** The document's address, the contract's own: tsc fails once the contract drops the operation. */
const documentPath = "/api/v0/openapi.json" satisfies keyof paths;

export const meta: Route.MetaFunction = () => [{ title: SITE_NAME }, { name: "robots", content: "noindex, nofollow" }];

export default function ApiDocsPage() {
  const { t } = useTranslation();
  const [spec, setSpec] = useState<unknown>();
  const [failure, setFailure] = useState<Error>();

  useEffect(() => {
    const controller = new AbortController();
    fetch(documentPath, { credentials: "omit", signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`GET ${documentPath} answered ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then(setSpec, (error: unknown) => {
        if (!controller.signal.aborted) setFailure(error instanceof Error ? error : new Error(String(error)));
      });
    return () => controller.abort();
  }, []);

  // a document nerve does not give is the route's error, which its error boundary shows
  if (failure) throw failure;

  return (
    <div className="flex size-full flex-col bg-surface-1">
      <PageHead title={`${t("api_documentation")} - ${SITE_NAME}`} />
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-subtle px-4 py-2">
        <h1 className="text-14 font-semibold">{t("api_documentation")}</h1>
        <Link to="/" className="text-13 text-secondary hover:text-primary">
          {t("back_to_nerve")}
        </Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {spec !== undefined && (
          <Suspense fallback={null}>
            <ApiDocument spec={spec} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
