/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import type { Webhook } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { EModalPosition, EModalWidth, ModalTitle } from "@nerve/ui";
// components
import { SecretModal } from "@/components/common/secret-modal";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import useKeypress from "@/hooks/use-keypress";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { useSecretOnce } from "@/hooks/use-secret-once";
// local imports
import { useTakeoverNote, useTakeoverNotice } from "./detail/webhook-owner";
import { WebhookSecretPanel } from "./secret-panel";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  webhook: Webhook;
};

/** The dialog that gives a webhook a new secret (M8 P4 spec 2.5, R1, R3). */
export function RegenerateSecretModal(props: Props) {
  const { isOpen, onClose, webhook } = props;
  return (
    <SecretModal isOpen={isOpen} onClose={onClose} position={EModalPosition.CENTER} width={EModalWidth.XL}>
      <RegenerateSecretDialog webhook={webhook} onClose={onClose} />
    </SecretModal>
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
 */
function RegenerateSecretDialog(props: DialogProps) {
  const { onClose, webhook } = props;
  const { t } = useTranslation();
  const { regenerateSecret } = useWebhooks();
  const note = useTakeoverNote(webhook);
  const tookOver = useTakeoverNotice();
  const toastRefusal = useRefusalToast();
  const { secret, busy, ask, leave } = useSecretOnce<string>(onClose);
  useKeypress("Escape", leave);

  const regenerate = () =>
    ask(() => regenerateSecret(webhook.id), {
      secretOf: (regenerated) => regenerated.secret,
      done: (regenerated) => tookOver(webhook, regenerated.webhook),
      failed: (error, open) => {
        if (open) toastRefusal(error);
      },
    });

  if (secret !== null)
    return (
      <WebhookSecretPanel
        title={t("workspace_settings.settings.webhooks.regenerate.done")}
        secret={secret}
        onClose={onClose}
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
        <Button variant="secondary" onClick={onClose} disabled={busy}>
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
