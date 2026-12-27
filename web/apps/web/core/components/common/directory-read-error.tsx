/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
import { useRefusalMessage } from "@/hooks/use-refusal-toast";

/** Why a dropdown could not read the directory it lists, and the button that reads it again. */
export function DirectoryReadError({ error, retry }: { error: unknown; retry: () => Promise<void> }) {
  const message = useRefusalMessage();
  const { t } = useTranslation();
  return (
    <div role="alert">
      {message(error)}{" "}
      <button type="button" onClick={() => void retry()}>
        {t("common.retry")}
      </button>
    </div>
  );
}
