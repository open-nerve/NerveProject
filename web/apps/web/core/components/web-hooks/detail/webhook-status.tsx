/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Webhook, WebhookDisabledReason } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { renderFormattedDate, renderFormattedTime } from "@nerve/utils";
// local imports
import { WebhookActiveSwitch } from "./active-switch";

/** Why a webhook is off, as its page says it: nerve's reason, or none, an admin's turning it off. */
const OFF: Record<WebhookDisabledReason | "admin", string> = {
  failures: "workspace_settings.settings.webhooks.detail.off.failures",
  owner_not_admin: "workspace_settings.settings.webhooks.detail.off.owner_not_admin",
  secret_unavailable: "workspace_settings.settings.webhooks.detail.off.secret_unavailable",
  backlog: "workspace_settings.settings.webhooks.detail.off.backlog",
  admin: "workspace_settings.settings.webhooks.detail.off.admin",
};

type Props = {
  webhook: Webhook;
  /** Opens the dialog that gives the webhook a new secret. */
  onRegenerate: () => void;
};

/**
 * Whether a webhook is on, and the switch that turns it on or off (M8 P4 spec 2.5; M8 design 3.7): off, why, and that
 * what was queued for it then ends in its turn and is not sent once it is on again (no countdown); on but failing,
 * since when (the first of its failures in a row, in the page's date format) and how many requests failed in a row. A
 * secret it can no longer use (the instance's signing key changed) is said prominently, with the way to a new one.
 */
export function WebhookStatus(props: Props) {
  const { webhook, onRegenerate } = props;
  const { t, language } = useTranslation();
  const since = webhook.failing_since;
  const failing =
    since === null
      ? undefined
      : {
          date: renderFormattedDate(since, language),
          time: renderFormattedTime(since),
          count: webhook.consecutive_failures,
        };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <h4 className="text-h6-medium text-primary">{t("workspace_settings.settings.webhooks.detail.status")}</h4>
        <WebhookActiveSwitch webhook={webhook} />
      </div>
      {webhook.is_active ? (
        <>
          <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.status.on")}</p>
          {failing && (
            <p className="text-13 text-secondary">
              {t("workspace_settings.settings.webhooks.detail.failing", failing)}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-13 text-secondary">{t(OFF[webhook.disabled_reason ?? "admin"], failing)}</p>
          <p className="text-13 text-tertiary">{t("workspace_settings.settings.webhooks.detail.off_queued")}</p>
        </>
      )}
      {!webhook.secret_available && (
        <div className="flex flex-col items-start gap-2 rounded-md border-[0.5px] border-subtle bg-warning-subtle px-3 py-2">
          <p className="text-13 text-primary">{t("workspace_settings.settings.webhooks.detail.secret_unavailable")}</p>
          <Button variant="secondary" size="sm" onClick={onRegenerate}>
            {t("workspace_settings.settings.webhooks.detail.secret_new")}
          </Button>
        </div>
      )}
    </section>
  );
}
