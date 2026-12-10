/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import { useTranslation } from "@nerve/i18n";
// components
import { ApiCallList } from "@/components/api-call/call-list";
import { ProfileSettingsHeading } from "@/components/settings/profile/heading";

/**
 * The account's log of its API calls, next to its tokens (M8 P4 spec 2.8, R6; M8 design 3.8, 15 H): it says what is
 * recorded, every authenticated write of the account's, a session's or a token's alike, the web app's own writes in the
 * background among them (the owner, 2026-12-08); what of a call is kept and for how long, 30 days; what is not
 * recorded, as the contract lists it (api/modules/audit.yaml); and that a record shows about a second later, and under
 * load may rarely be dropped. Then the log itself.
 */
export function ApiCallsProfileSettings() {
  const { t } = useTranslation();

  return (
    <div className="size-full">
      <ProfileSettingsHeading
        title={t("account_settings.api_calls.title")}
        description={t("account_settings.api_calls.description")}
      />
      <div className="mt-2 flex flex-col gap-1 text-body-xs-regular text-tertiary">
        <p>{t("account_settings.api_calls.web_writes")}</p>
        <p>{t("account_settings.api_calls.kept")}</p>
        <p>{t("account_settings.api_calls.not_recorded")}</p>
        <p>{t("account_settings.api_calls.delay")}</p>
      </div>
      <div className="mt-7">
        <ApiCallList />
      </div>
    </div>
  );
}
