/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
import { PageHead } from "@/components/core/page-title";
import { ConnectionsPage } from "@/components/settings/profile/connections/connections";

export default function ConnectionsRoute() {
  const { t } = useTranslation();
  return (
    <>
      <PageHead title={t("account_settings.connections.title")} />
      <ConnectionsPage />
    </>
  );
}
