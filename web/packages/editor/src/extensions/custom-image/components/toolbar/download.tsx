/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { DownloadOutline } from "@makeplane/propel/icons";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "@nerve/i18n";
export function ImageDownloadAction({
  download,
  tabIndex,
}: {
  download: (signal: AbortSignal) => Promise<void>;
  tabIndex?: number;
}) {
  const { t } = useTranslation();
  const active = useRef<AbortController | undefined>(undefined);
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = undefined;
    },
    []
  );
  const start = () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setFailed(false);
    void download(controller.signal)
      .catch(() => {
        if (active.current === controller && !controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (active.current === controller) {
          active.current = undefined;
          setBusy(false);
        }
      });
  };
  return (
    <>
      <button
        type="button"
        tabIndex={tabIndex}
        onClick={start}
        // disabled, it would lose the focus of the one who pressed it
        aria-disabled={busy}
        aria-label={t(busy ? "editor.image.downloading" : "editor.image.download")}
        className="grid h-full shrink-0 place-items-center text-white"
      >
        <DownloadOutline className="size-4" />
      </button>
      {busy && (
        <button
          type="button"
          tabIndex={tabIndex}
          onClick={() => {
            active.current?.abort();
            active.current = undefined;
            setBusy(false);
          }}
        >
          {t("common.cancel")}
        </button>
      )}
      {failed && <span role="alert">{t("editor.image.download_failed")}</span>}
    </>
  );
}
