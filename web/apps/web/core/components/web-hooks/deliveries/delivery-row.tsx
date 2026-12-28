/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId, useState } from "react";
// nerve imports
import type { WebhookDelivery, WebhookDeliveryError, WebhookDeliveryHeaders } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { renderFormattedDate, renderFormattedTime } from "@nerve/utils";

/** Why no status came, as the log says it. */
const FAILED: Record<WebhookDeliveryError, string> = {
  timeout: "workspace_settings.settings.webhooks.deliveries.failed.timeout",
  unreachable: "workspace_settings.settings.webhooks.deliveries.failed.unreachable",
  blocked: "workspace_settings.settings.webhooks.deliveries.failed.blocked",
  internal: "workspace_settings.settings.webhooks.deliveries.failed.internal",
};

/** The five headers a request is sent with, in the order they are written (M8 design 3.4). */
const HEADERS: (keyof WebhookDeliveryHeaders)[] = [
  "Content-Type",
  "User-Agent",
  "X-Nerve-Event",
  "X-Nerve-Delivery",
  "X-Nerve-Signature",
];

/** A body as it was sent or answered: text, never markup (React escapes it). */
function Body({ text }: { text: string }) {
  return (
    <pre className="max-h-80 overflow-auto rounded-md bg-layer-1 p-2 text-11 break-all whitespace-pre-wrap text-primary">
      {text}
    </pre>
  );
}

type Props = {
  delivery: WebhookDelivery;
};

/**
 * A request sent to a webhook, as its log lists it (M8 P4 spec 2.6; M8 design 3.7): when, the event (a test delivery
 * by name), which attempt, how it ended (the status, or why none came) and how long it took. Its button opens it, by
 * the keyboard too, to the request as sent (its URL, five headers and body, said when cut to its first 64 KiB) and the
 * answer's body (its first 4 KiB), both as text. Of a delivery nerve gave up, after how many tries, for good, in
 * place of the attempt; it opens to why, and by which id the server's log has the rest.
 */
export function DeliveryRow(props: Props) {
  const { delivery } = props;
  const { t, language } = useTranslation();
  const [open, setOpen] = useState(false);
  const region = useId();
  const { created_at: at, request_headers: headers } = delivery;

  return (
    <li className="border-b-[0.5px] border-subtle">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={region}
        onClick={() => setOpen(!open)}
        className="grid w-full grid-cols-5 gap-4 px-2 py-2 text-left text-13 text-primary hover:bg-layer-1"
      >
        <span>{`${renderFormattedDate(at, language)} ${renderFormattedTime(at)}`}</span>
        <span className="break-all">
          {delivery.event_type === "webhook.ping"
            ? t("workspace_settings.settings.webhooks.deliveries.ping")
            : delivery.event_type}
        </span>
        <span>
          {delivery.given_up_after === null
            ? t("workspace_settings.settings.webhooks.deliveries.attempt", { attempt: delivery.attempt })
            : t("workspace_settings.settings.webhooks.deliveries.given_up", { tries: delivery.given_up_after })}
        </span>
        <span>{delivery.error_kind === null ? String(delivery.response_status) : t(FAILED[delivery.error_kind])}</span>
        <span>
          {delivery.given_up_after === null &&
            t("workspace_settings.settings.webhooks.deliveries.duration", { ms: delivery.duration_ms })}
        </span>
      </button>
      <div id={region} hidden={!open} className="space-y-3 px-2 pb-3 text-13 text-secondary">
        {open && headers === null && (
          <>
            <p className="break-all">{delivery.request_url}</p>
            <p className="break-all">
              {t("workspace_settings.settings.webhooks.deliveries.given_up_why", { delivery: delivery.delivery_id })}
            </p>
          </>
        )}
        {open && headers !== null && (
          <>
            <p className="break-all">{delivery.request_url}</p>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-11">
              {HEADERS.map((name) => (
                <div key={name} className="contents">
                  <dt className="text-tertiary">{name}</dt>
                  <dd className="break-all text-primary">{headers[name]}</dd>
                </div>
              ))}
            </dl>
            <h5 className="text-13 text-primary">
              {t("workspace_settings.settings.webhooks.deliveries.request_body")}
            </h5>
            {delivery.request_truncated && <p>{t("workspace_settings.settings.webhooks.deliveries.truncated")}</p>}
            <Body text={delivery.request_body} />
            <h5 className="text-13 text-primary">
              {t("workspace_settings.settings.webhooks.deliveries.response_body")}
            </h5>
            {delivery.response_body === null ? (
              <p>{t("workspace_settings.settings.webhooks.deliveries.no_response")}</p>
            ) : (
              <Body text={delivery.response_body} />
            )}
          </>
        )}
      </div>
    </li>
  );
}
