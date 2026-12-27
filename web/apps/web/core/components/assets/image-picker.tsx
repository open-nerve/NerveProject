/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { observer } from "mobx-react";
import type { Asset } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import type { UploadSession } from "@/store/asset/upload-session";
import { useUploadCommand } from "./use-upload-command";

export type ImagePickerProps = {
  upload: UploadSession;
  currentImage?: ReactNode;
  canRemove?: boolean;
  busyBinding?: boolean;
  onSubmit(asset: Asset | null): Promise<void>;
  onSaved?(): void;
  onCancel(): void;
  onBusyChange?(busy: boolean): void;
};
/** What the button does, by what is next for the image (UploadSession.next). */
const LABELS: Record<NonNullable<UploadSession["next"]>, string> = {
  send: "image_upload.upload_save",
  prepare: "image_upload.retry",
  confirm: "image_upload.check_upload",
  restart: "image_upload.upload_again",
  use: "image_upload.save",
};
/** The parent owns the session lifetime and the owner write; this content may also live inside a project form. */
export const ImagePicker = observer(function ImagePicker(props: ImagePickerProps) {
  const { upload, busyBinding = false, onSubmit, onSaved, onCancel, onBusyChange } = props;
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const errorElement = useRef<HTMLParagraphElement>(null);
  const [binding, setBinding] = useState(false);
  const command = useUploadCommand({ upload, words: "image_upload", held: busyBinding, onBusyChange });
  const { busy, disabled, error, choice } = command;
  useLayoutEffect(() => {
    if (!upload.current) return;
    if (error) errorElement.current?.focus({ preventScroll: true });
    else if (!busy && upload.phase === "selected") submitButton.current?.focus({ preventScroll: true });
    else if (!busy && upload.phase === "cancelled") input.current?.focus({ preventScroll: true });
  }, [error, choice, upload, upload.phase, busy]);

  const perform = (remove: boolean) =>
    command.run(async (alive) => {
      if (remove) upload.cancel();
      const asset = remove ? null : await upload.resume();
      if (!alive() || asset === undefined) return;
      setBinding(true);
      try {
        await onSubmit(asset);
      } finally {
        setBinding(false);
      }
      if (alive()) onSaved?.();
    });
  return (
    <div className="space-y-4">
      <div
        aria-label={t("image_upload.drop")}
        className="relative grid min-h-52 place-items-center rounded-lg border-2 border-dashed border-subtle p-4"
        {...command.dropTarget}
      >
        {upload.previewURL ? (
          <img
            src={upload.previewURL}
            alt={t("image_upload.preview")}
            className="max-h-72 max-w-full rounded-md object-contain"
          />
        ) : (
          (props.currentImage ?? <p className="text-13 text-secondary">{t("image_upload.drop")}</p>)
        )}
      </div>
      <div className="space-y-2">
        <label htmlFor={id} className="block text-13 font-medium">
          {t("image_upload.choose")}
        </label>
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          disabled={disabled}
          aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`}
          aria-invalid={!!error}
          className="block w-full rounded-md text-13 focus-visible:outline-2 focus-visible:outline-accent-strong"
          onChange={command.onChange}
        />
        <p id={`${id}-help`} className="text-12 text-secondary">
          {t("image_upload.formats")}
        </p>
      </div>
      <p aria-live="polite" aria-atomic="true" className="text-13 text-secondary">
        {t(`image_upload.phases.${binding || busyBinding ? "binding" : upload.phase}`)}
      </p>
      {error && (
        <p ref={errorElement} id={`${id}-error`} role="alert" tabIndex={-1} className="text-13 text-danger-primary">
          {t(error)}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {props.canRemove && (
          <Button
            type="button"
            variant="error-outline"
            disabled={disabled}
            onClick={() => {
              void perform(true);
            }}
          >
            {t("image_upload.remove")}
          </Button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {upload.busy && (
            <Button type="button" variant="secondary" disabled={binding || busyBinding} onClick={command.cancel}>
              {t("image_upload.cancel_upload")}
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              upload.cancel();
              onCancel();
            }}
          >
            {t("cancel")}
          </Button>
          <Button
            ref={submitButton}
            type="button"
            variant="primary"
            disabled={disabled || !upload.next}
            onClick={() => {
              void perform(false);
            }}
          >
            {t(LABELS[upload.next ?? "send"])}
          </Button>
        </div>
      </div>
    </div>
  );
});
