/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
import { ReadGate } from "@/components/common/read-gate";
import { SettingsHeading } from "@/components/settings/heading";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useUser } from "@/hooks/store/user";
import { useNextPage } from "@/hooks/use-next-page";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// lib
import { toFirstNew } from "@/lib/focus";
import { followInSession } from "@/lib/in-session";
import { useSessionSWR } from "@/lib/use-session-swr";
// local imports
import { RouteWebhookFallback } from "../detail/webhook-detail";
import { ownedBy } from "../owned-by";
import { useRouteWebhook } from "../use-route-webhook";
import { DeliveryRow } from "./delivery-row";

type Props = {
  /** The webhook the route names. */
  webhookId: string;
};

/**
 * A webhook's delivery log (M8 P4 spec 2.6, R7, R10; M8 design 3.7), of the route's workspace's webhook alone
 * (useRouteWebhook): its log is not asked for until nerve has answered that the webhook is the route's, so that nothing
 * of another workspace's is drawn or asked; until then RouteWebhookFallback's. A read of either that fails is said over
 * the rows. The requests nerve answers, the caller's
 * rows alone, the newest first, kept 30 days, and to a caller who is not its owner that the log is the owner's; why
 * nerve could not read it, with a retry; none yet; else the rows, and "Older records" while nerve gives a cursor, each
 * older page asked by the cursor the store holds as its read goes out (fetchMoreDeliveries), not pressable while one
 * is out. Refresh reads the first page again. The way back to the webhook's page.
 */
export const WebhookDeliveries = observer(function WebhookDeliveries(props: Props) {
  const { webhookId } = props;
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const route = useRouteWebhook(webhookId);
  const { deliveriesOf, fetchDeliveries, fetchMoreDeliveries } = useWebhooks();
  const { data: user } = useUser();
  const refusalToast = useRefusalToast();
  const read = useSessionSWR(route.status === "found" ? ["WEBHOOK_DELIVERIES", webhookId] : null, (id) =>
    fetchDeliveries(id)
  );
  // the reads of older pages out: a press while one is out queues behind it (fetchMoreDeliveries)
  const [olderOut, setOlderOut] = useState(0);
  const older = async () => {
    setOlderOut((n) => n + 1);
    await followInSession(() => fetchMoreDeliveries(webhookId), { failed: refusalToast });
    setOlderOut((n) => n - 1);
  };

  const rows = useRef<HTMLUListElement>(null);
  const nextPage = useNextPage({
    reading: olderOut > 0,
    load: () => void older(),
    onward: toFirstNew(() => rows.current?.children, "button"),
  });

  if (!workspace || route.status !== "found")
    return <RouteWebhookFallback route={route} workspaceSlug={workspace?.slug} />;

  const { webhook } = route;
  const page = deliveriesOf(webhook.id);
  return (
    <div className="w-full space-y-4">
      <Link to={`/${workspace.slug}/settings/webhooks/${webhook.id}`} className="text-13 text-accent-primary">
        {t("workspace_settings.settings.webhooks.deliveries.back")}
      </Link>
      <SettingsHeading
        title={t("workspace_settings.settings.webhooks.deliveries.title")}
        description={t("workspace_settings.settings.webhooks.deliveries.description", { url: webhook.url })}
        control={
          <Button variant="secondary" disabled={read.isValidating} onClick={() => void read.mutate()}>
            {t("workspace_settings.settings.webhooks.deliveries.refresh")}
          </Button>
        }
      />
      {!ownedBy(webhook, user?.id) && (
        <p className="rounded-md border-[0.5px] border-subtle bg-layer-1 px-3 py-2 text-13 text-primary">
          {t("workspace_settings.settings.webhooks.deliveries.not_owner")}
        </p>
      )}
      <ReadGate
        reads={[route.read, read]}
        held={page}
        loader={
          <div className="grid place-items-center p-4">
            <LogoSpinner />
          </div>
        }
      >
        {(held) => (
          <>
            {held.data.length === 0 && held.next_cursor === null && (
              <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.deliveries.empty")}</p>
            )}
            {held.data.length > 0 && (
              <ul ref={rows}>
                {held.data.map((delivery) => (
                  <DeliveryRow key={delivery.id} delivery={delivery} />
                ))}
              </ul>
            )}
            {held.next_cursor !== null && (
              <Button
                variant="secondary"
                {...nextPage}
                className="aria-disabled:cursor-default aria-disabled:text-disabled"
              >
                {t("workspace_settings.settings.webhooks.deliveries.older")}
              </Button>
            )}
          </>
        )}
      </ReadGate>
    </div>
  );
});
