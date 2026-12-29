/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { AlertModalCore } from "@nerve/ui";
// local imports
import { useUnsentForm } from "./leave-guard";

type Props = {
  /** Whether the user has copied it here; copied in another way, he is asked all the same. */
  isCopied: boolean;
  /** Closes the dialog that shows it, and it with that. */
  onClose: () => void;
};

/** Asks before the page is left while a secret that shows this once, in the dialog around it, has not been copied. */
export const ShownOnceQuestion = observer(function ShownOnceQuestion({ isCopied, onClose }: Props) {
  const { t } = useTranslation();
  const leaving = useUnsentForm(!isCopied, { asksItself: true });
  return (
    <AlertModalCore
      isOpen={!!leaving}
      variant="danger"
      title={t("shown_once.title")}
      content={t("shown_once.content")}
      primaryButtonText={{ loading: t("leave"), default: t("leave") }}
      secondaryButtonText={t("common.cancel")}
      isSubmitting={false}
      handleSubmit={() => {
        leaving?.leave();
        onClose();
      }}
      handleClose={() => leaving?.stay()}
    />
  );
});
