/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useRef, useState } from "react";
import type { ApiTokenCreated } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { CopyOutline } from "@makeplane/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
// ui
import { ModalTitle } from "@nerve/ui";
import { renderFormattedDate, renderFormattedTime } from "@nerve/utils";
// components
import { ShownOnceQuestion } from "@/components/common/shown-once-question";
// hooks
import { useCopyText } from "@/hooks/use-copy-link";
import { usePlatformOS } from "@/hooks/use-platform-os";

type Props = {
  handleClose: () => void;
  /** The new token, with the token itself, which shows here this once. */
  tokenDetails: ApiTokenCreated;
};

export function GeneratedTokenDetails(props: Props) {
  const { handleClose, tokenDetails } = props;
  const { isMobile } = usePlatformOS();
  const { t, language } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);
  const copyText = useCopyText(() => setIsCopied(true));
  const shown = useRef<HTMLButtonElement>(null);
  // the form's button that had the focus is gone with the form
  useLayoutEffect(() => shown.current?.focus(), []);

  return (
    <div className="w-full p-5">
      <ShownOnceQuestion isCopied={isCopied} onClose={handleClose} />
      <div className="w-full space-y-3 text-wrap">
        <ModalTitle className="text-16 leading-6 font-medium text-primary">
          {t("workspace_settings.key_created")}
        </ModalTitle>
        <p className="text-13 text-placeholder">{t("workspace_settings.copy_key")}</p>
      </div>
      <button
        ref={shown}
        type="button"
        onClick={() => void copyText(tokenDetails.token, t("workspace_settings.token_copied"))}
        className="mt-4 flex w-full items-center justify-between truncate rounded-md border-[0.5px] border-subtle px-3 py-2 text-13 font-medium focus-visible:outline-offset-2"
      >
        <span className="truncate pr-2">{tokenDetails.token}</span>
        <Tooltip label={t("account_settings.api_tokens.copy")} disabled={isMobile}>
          <CopyOutline className="h-4 w-4 flex-shrink-0 text-placeholder" />
        </Tooltip>
      </button>
      <div className="mt-6 flex items-center justify-between">
        <p className="text-11 text-placeholder">
          {tokenDetails.expires_at
            ? t("account_settings.api_tokens.expires_at", {
                date: renderFormattedDate(tokenDetails.expires_at, language),
                time: renderFormattedTime(tokenDetails.expires_at),
              })
            : t("workspace_settings.settings.api_tokens.never_expires")}
        </p>
        <Button variant="secondary" onClick={handleClose}>
          {t("close")}
        </Button>
      </div>
    </div>
  );
}
