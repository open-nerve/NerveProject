/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useLayoutEffect, useRef, useState } from "react";
import { CopyOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { ModalTitle } from "@nerve/ui";
// components
import { ShownOnceQuestion } from "@/components/common/shown-once-question";
// hooks
import { useCopyText } from "@/hooks/use-copy-link";

type Props = {
  /** The dialog's title on this screen: what gave the webhook its secret. */
  title: string;
  /** The webhook's secret, which nerve answered this once. */
  secret: string;
  /** Closes the dialog, and the secret with it. */
  onClose: () => void;
};

/**
 * A webhook's secret, shown this once (M8 P4 spec 2.4, R3; M8 design 3.4): as text, which has the focus once it shows,
 * and copied through the copy hook, whose toast says only that it was copied, never the secret; no download. It is the
 * dialog's own state, which goes as the dialog closes: nothing else on the page, nor in the browser's storage, ever
 * holds it. Only its Close closes the dialog: the dialog gets no handleClose here. Until it is copied, the page is not
 * left without a question.
 */
export function WebhookSecretPanel(props: Props) {
  const { title, secret, onClose } = props;
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);
  const copyText = useCopyText(() => setIsCopied(true));
  const shown = useRef<HTMLButtonElement>(null);
  // the form's button that had the focus is gone with the form
  useLayoutEffect(() => shown.current?.focus(), []);

  return (
    <div className="space-y-5 p-5">
      <ShownOnceQuestion isCopied={isCopied} onClose={onClose} />
      <ModalTitle className="text-18 font-medium text-secondary">{title}</ModalTitle>
      <p className="text-13 text-secondary">{t("workspace_settings.settings.webhooks.created.once")}</p>
      <button
        ref={shown}
        type="button"
        onClick={() =>
          void copyText(secret, t("workspace_settings.settings.webhooks.toasts.secret_key_copied.message"))
        }
        className="flex w-full items-center justify-between gap-3 rounded-md border-[0.5px] border-subtle px-3 py-2 text-left text-13 focus-visible:outline-offset-2"
      >
        <span className="font-mono break-all">{secret}</span>
        <span className="flex shrink-0 items-center gap-1 text-placeholder">
          <CopyOutline className="h-4 w-4" />
          {t("workspace_settings.settings.webhooks.created.copy")}
        </span>
      </button>
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          {t("close")}
        </Button>
      </div>
    </div>
  );
}
