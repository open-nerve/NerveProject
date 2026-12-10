/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { Webhook } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useUser } from "@/hooks/store/user";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { followInSession } from "@/lib/in-session";
// local imports
import { ownedBy } from "../owned-by";

type Props = {
  webhook: Webhook;
};

/**
 * Sends a webhook a test delivery (M8 P4 spec 2.6; M8 design 3.7), on or off: once nerve queued it, a toast says so,
 * and to a caller who is not its owner that its record is the owner's alone, as the log is (asked again before it is
 * sent, nerve answers the same delivery, said the same way). nerve's refusal (the instance's deliveries off) in its
 * own words (errorMessageKey). It takes nothing over and says nothing of it; not pressable while it is out. Its
 * follow-ups are those of the session it was sent in (followInSession).
 */
export const WebhookPingButton = observer(function WebhookPingButton(props: Props) {
  const { webhook } = props;
  const { t } = useTranslation();
  const { pingWebhook } = useWebhooks();
  const { data: user } = useUser();
  const toastRefusal = useRefusalToast();
  const [busy, setBusy] = useState(false);
  const out = useRef(false);

  const ping = async () => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    // the log, and the record of this test delivery in it, are the owner's alone (M8 design 3.7)
    const owner = ownedBy(webhook, user?.id);
    await followInSession(() => pingWebhook(webhook.id), {
      done: () =>
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("toast.success"),
          message: t(
            owner
              ? "workspace_settings.settings.webhooks.ping.queued"
              : "workspace_settings.settings.webhooks.ping.queued_not_owner"
          ),
        }),
      failed: (error) => toastRefusal(error),
    });
    out.current = false;
    setBusy(false);
  };

  return (
    <Button variant="secondary" disabled={busy} onClick={() => void ping()}>
      {t("workspace_settings.settings.webhooks.ping.action")}
    </Button>
  );
});
