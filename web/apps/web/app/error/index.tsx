/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// hooks
import { useNavigate } from "react-router";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// lib
import { isStaleAssetError } from "@/lib/stale-asset-error";
// layouts
import { DevErrorComponent } from "./dev";
import { ProdErrorComponent } from "./prod";
import { UnloadedPage } from "./unloaded";

export function CustomErrorComponent({ error }: { error: unknown }) {
  // router
  const navigate = useNavigate();
  const { t } = useTranslation();

  const handleGoHome = () => navigate("/");
  const handleReload = () => window.location.reload();

  if (import.meta.env.DEV) {
    return <DevErrorComponent error={error} onGoHome={handleGoHome} onReload={handleReload} />;
  }

  if (isStaleAssetError(error)) return <UnloadedPage onGoHome={handleGoHome} />;

  return (
    <ProdErrorComponent title={t("page_error.title")} description={t("page_error.description")}>
      <Button variant="primary" size="lg" onClick={handleGoHome}>
        {t("page_error.go_home")}
      </Button>
    </ProdErrorComponent>
  );
}
