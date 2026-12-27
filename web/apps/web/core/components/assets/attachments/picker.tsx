/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useId, useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import type { Asset } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { formatFileSize } from "@nerve/utils";
import type { UploadSession } from "@/store/asset/upload-session";
import { useUploadCommand } from "../use-upload-command";
export type AttachmentPickerProps = {
  upload: UploadSession;
  onUploaded(asset: Asset): Promise<void>;
  onBusyChange?(busy: boolean): void;
  /** Hears which file did not come, and why, which the picker says itself as long as it is there. */
  onFailed?(file: File, error: unknown): void;
};
/** What the button does, by what is next for the file (UploadSession.next). */
const LABELS: Record<NonNullable<UploadSession["next"]>, string> = {
  send: "content_files.upload",
  prepare: "content_files.retry_upload",
  confirm: "content_files.check_upload",
  restart: "content_files.upload_again",
  use: "content_files.use_file",
};
export const AttachmentPicker = observer(function AttachmentPicker({
  upload,
  onUploaded,
  onBusyChange,
  onFailed,
}: AttachmentPickerProps) {
  const { t } = useTranslation();
  const id = useId();
  const frame = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const command = useUploadCommand({ upload, words: "content_files", onBusyChange });
  const { disabled, error, choice } = command;
  /** The choice whose file has gone where it was for. */
  const [used, setUsed] = useState<typeof choice>();
  const completed = !!choice && used === choice;
  useLayoutEffect(() => {
    if (!upload.current) return;
    if (error) alert.current?.focus({ preventScroll: true });
    else if (completed || upload.phase === "cancelled") {
      // The user may have gone on to something else while the file was on its way, and keeps the focus there.
      const holder = document.activeElement;
      if (!holder || holder === document.body || frame.current?.contains(holder))
        input.current?.focus({ preventScroll: true });
    } else if (upload.phase === "selected") submit.current?.focus({ preventScroll: true });
  }, [error, choice, upload, upload.phase, completed]);
  const perform = () =>
    command.run(async (alive) => {
      const asset = await upload.resume().catch((reason: unknown) => {
        if (alive() && choice?.file) onFailed?.(choice.file, reason);
        throw reason;
      });
      if (!alive() || !asset) return;
      await onUploaded(asset);
      if (alive()) setUsed(choice);
    });
  return (
    <div ref={frame} className="space-y-3">
      <div
        className="rounded-md border border-dashed border-subtle p-3 text-13 text-secondary"
        aria-label={t("content_files.drop")}
        {...command.dropTarget}
      >
        {t("content_files.drop")}
      </div>
      <label className="block text-13" htmlFor={id}>
        {t("content_files.choose")}
      </label>
      <input
        ref={input}
        id={id}
        type="file"
        disabled={disabled}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        className="block max-w-full text-13"
        onChange={command.onChange}
      />
      {choice?.file && upload.phase !== "idle" && (
        <p className="text-13 break-words">
          {choice.file.name}
          <span className="ml-2 text-secondary">{formatFileSize(choice.file.size)}</span>
        </p>
      )}
      <p aria-live="polite" aria-atomic="true" className="text-13 text-secondary">
        {t(`content_files.phases.${upload.phase}`)}
      </p>
      {error && (
        <p ref={alert} id={`${id}-error`} role="alert" tabIndex={-1} className="text-13 text-danger-primary">
          {t(error)}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          ref={submit}
          type="button"
          variant="secondary"
          disabled={disabled || completed || !upload.next}
          onClick={() => {
            void perform();
          }}
        >
          {t(LABELS[completed || !upload.next ? "send" : upload.next])}
        </Button>
        {upload.busy && (
          <Button type="button" variant="secondary" onClick={command.cancel}>
            {t("content_files.cancel_upload")}
          </Button>
        )}
      </div>
    </div>
  );
});
