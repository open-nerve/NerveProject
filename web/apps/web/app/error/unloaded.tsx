/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
// lib
import { recoverFromStaleAsset, reloadsForStaleAsset } from "@/lib/stale-asset-error";
// local
import { ProdErrorComponent } from "./prod";

/** How long the load by itself may take, not to have been stopped by the person or by a server that does not answer. */
const RELOAD_WAIT_MS = 10_000;

/**
 * In place of a page whose file the app did not get. The tab loads itself again first, once: the file may be of a build
 * that nerve no longer has. Then it says so and stays, until the person retries, which loads it all again: neither the
 * router nor the browser asks again for a file that failed. A retry that nerve does not answer leaves it as it is, where
 * a load would leave the browser's own page.
 */
export function UnloadedPage({ onGoHome }: { onGoHome: () => void }) {
  const { t } = useTranslation();
  const [reloads, setReloads] = useState(reloadsForStaleAsset);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!reloads) return;
    recoverFromStaleAsset();
    const waited = setTimeout(() => setReloads(false), RELOAD_WAIT_MS);
    return () => clearTimeout(waited);
  }, [reloads]);

  const retry = async () => {
    setRetrying(true);
    try {
      await fetch("/", { cache: "no-store" });
      window.location.reload();
    } catch {
      setRetrying(false);
    }
  };

  if (reloads)
    return (
      <div className="relative flex h-screen w-full items-center justify-center bg-canvas">
        <LogoSpinner />
      </div>
    );
  return (
    <ProdErrorComponent title={t("page_error.unloaded_title")} description={t("page_error.unloaded_description")}>
      <Button variant="primary" size="lg" loading={retrying} onClick={() => void retry()}>
        {t("common.retry")}
      </Button>
      <Button variant="secondary" size="lg" onClick={onGoHome}>
        {t("page_error.go_home")}
      </Button>
    </ProdErrorComponent>
  );
}
