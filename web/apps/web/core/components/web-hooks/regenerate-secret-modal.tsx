/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useLayoutEffect, useRef, useState } from "react";
// nerve imports
import type { Webhook } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import useKeypress from "@/hooks/use-keypress";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { followInSession } from "@/lib/in-session";
// local imports
import { useTakeoverNote, useTakeoverNotice } from "./detail/webhook-owner";
import { WebhookSecretPanel } from "./secret-panel";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  webhook: Webhook;
};

/**
 * The dialog that gives a webhook a new secret (M8 P4 spec 2.5, R1, R3). Its page keeps it mounted: what it holds, the
 * new secret above all, is its content's (RegenerateSecretDialog), which goes as it closes (ModalCore unmounts what is
 * inside its panel alone). Closed, it gives the focus back to what opened it.
 */
export function RegenerateSecretModal(props: Props) {
  const { isOpen, onClose, webhook } = props;
  return (
    <ModalCore isOpen={isOpen} dismiss={onClose} position={EModalPosition.CENTER} width={EModalWidth.XL}>
      <RegenerateSecretDialog webhook={webhook} onClose={onClose} />
    </ModalCore>
  );
}

type DialogProps = {
  onClose: () => void;
  webhook: Webhook;
};

/**
 * The dialog's content, for one opening: it asks first, saying that the old secret stops at once and the retries
 * queued are signed with the new one, and to a caller who does not own the webhook, that he takes it over. Confirmed,
 * it shows the new secret, which only its Close closes (M8 P4 spec R3); refused, it says why in a toast and stays.
 * nerve's answer is followed only in the session it was sent in (followInSession, v0 design 7.7) and in its phase,
 * which moves on as the dialog closes and as it unmounts: one answered once the tab is another account's, or once its
 * dialog closed, draws no secret. While the change is out, nothing closes it.
 */
function RegenerateSecretDialog(props: DialogProps) {
  const { onClose, webhook } = props;
  const { t } = useTranslation();
  const { regenerateSecret } = useWebhooks();
  const note = useTakeoverNote(webhook);
  const tookOver = useTakeoverNotice();
  const toastRefusal = useRefusalToast();
  const [busy, setBusy] = useState(false);
  const out = useRef(false);
  // The new secret: here alone, while the dialog shows it.
  const [secret, setSecret] = useState<string | null>(null);
  const phase = useRef(0);
  useLayoutEffect(
    () => () => {
      phase.current += 1;
    },
    []
  );

  const close = () => {
    phase.current += 1;
    onClose();
  };
  // The question closes on Escape, but while its change is out; the secret's screen does not (only its Close does).
  useKeypress("Escape", () => {
    if (secret === null && !out.current) close();
  });

  const regenerate = async () => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    const opening = phase.current;
    await followInSession(() => regenerateSecret(webhook.id), {
      done: (regenerated) => {
        tookOver(webhook, regenerated.webhook);
        if (phase.current === opening) setSecret(regenerated.secret);
      },
      failed: (error) => {
        if (phase.current === opening) toastRefusal(error);
      },
    });
    out.current = false;
    if (phase.current === opening) setBusy(false);
  };

  if (secret !== null)
    return (
      <WebhookSecretPanel
        title={t("workspace_settings.settings.webhooks.regenerate.done")}
        secret={secret}
        onClose={close}
      />
    );
  return (
    <>
      <div className="space-y-3 p-5">
        <ModalTitle className="text-16 font-medium">
          {t("workspace_settings.settings.webhooks.regenerate.title")}
        </ModalTitle>
        <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.regenerate.body")}</p>
        {note && <p className="text-13 break-words text-secondary">{note}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t-[0.5px] border-subtle px-5 py-4">
        <Button variant="secondary" onClick={close} disabled={busy}>
          {t("cancel")}
        </Button>
        <Button variant="primary" onClick={() => void regenerate()} loading={busy}>
          {busy
            ? t("workspace_settings.settings.webhooks.regenerate.confirming")
            : t("workspace_settings.settings.webhooks.regenerate.confirm")}
        </Button>
      </div>
    </>
  );
}
