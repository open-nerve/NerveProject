/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
import { PageHead } from "@/components/core/page-title";
import { ConsentPage } from "@/components/settings/profile/connections/consent";

export default function ConsentRoute() {
  const { t } = useTranslation();
  return (
    <>
      <PageHead title={t("account_settings.connections.request")} />
      <ConsentPage />
    </>
  );
}
