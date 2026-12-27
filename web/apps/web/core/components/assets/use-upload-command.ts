/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { UploadFailure } from "@/lib/asset-upload";
import { errorMessageKey } from "@/lib/error-messages";
import { FileSelectionError, type UploadSession } from "@/store/asset/upload-session";

/** Where a picker's words are, among them its errors': those of a choice, of a drop and of the transfer. */
export type UploadWords = "image_upload" | "content_files";

/** Why an upload has come to nothing, in the picker's words, or in those of nerve's refusals. */
export function uploadErrorKey(words: UploadWords, error: unknown): string {
  if (error instanceof FileSelectionError || error instanceof UploadFailure) return `${words}.errors.${error.kind}`;
  return errorMessageKey(error);
}

/** What was chosen instead of one file. */
type NotOneFile = "multiple" | "directory" | "not_file";

/** The file of a drop. An image dragged from a page comes with its address and its markup beside it. */
function droppedFile({ files, items }: DataTransfer): File | NotOneFile {
  const dropped = [...items].filter((item) => item.kind === "file");
  if (files.length > 1 || dropped.length > 1) return "multiple";
  if (dropped.some((item) => item.webkitGetAsEntry?.()?.isDirectory)) return "directory";
  return files[0] ?? "not_file";
}

/**
 * What a picker of a file does with its upload: takes the file, by its input or a drop on it, and runs what is to be
 * done with it, one at a time, busy meanwhile, as while held. The parent owns the session's lifetime, and hears by
 * onBusyChange whether something runs, for the last time as the picker goes.
 */
export function useUploadCommand({
  upload,
  words,
  held = false,
  onBusyChange,
}: {
  upload: UploadSession;
  words: UploadWords;
  held?: boolean;
  onBusyChange?(busy: boolean): void;
}) {
  const life = useRef({ mounted: false, operation: 0 });
  const pending = useRef(false);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<string>();
  /** What was chosen last, another object each time: its file, none if that was refused. */
  const [choice, setChoice] = useState<{ file?: File }>();
  const busy = working || held || upload.busy;
  const disabled = busy || !upload.current;
  const report = useRef(onBusyChange);
  useLayoutEffect(() => {
    report.current = onBusyChange;
  }, [onBusyChange]);
  useEffect(() => {
    const lifetime = life.current;
    lifetime.mounted = true;
    return () => {
      lifetime.mounted = false;
      ++lifetime.operation;
      // What runs reports nothing more: a dialog, or a draft to be published, would wait for its end for good.
      if (pending.current) report.current?.(false);
    };
  }, []);
  const end = () => {
    pending.current = false;
    setWorking(false);
    onBusyChange?.(false);
  };
  /** Runs work, which asks alive after each wait whether the picker is still at it: not once cancelled, or gone. */
  const run = async (work: (alive: () => boolean) => Promise<void>) => {
    if (disabled || pending.current) return;
    pending.current = true;
    const operation = ++life.current.operation;
    const alive = () => life.current.mounted && life.current.operation === operation && upload.current;
    setWorking(true);
    setFailure(undefined);
    onBusyChange?.(true);
    try {
      await work(alive);
    } catch (error) {
      if (alive()) setFailure(uploadErrorKey(words, error));
    } finally {
      if (alive()) end();
    }
  };
  const cancel = () => {
    if (!upload.busy) return;
    ++life.current.operation;
    upload.cancel();
    setFailure(undefined);
    end();
  };
  const take = (chosen: File | NotOneFile) => {
    if (disabled || pending.current) return;
    const refused = typeof chosen === "string";
    if (refused) upload.cancel();
    else upload.select(chosen);
    setFailure(refused ? `${words}.errors.${chosen}` : undefined);
    setChoice(refused ? {} : { file: chosen });
  };
  return {
    busy,
    disabled,
    error: !upload.current
      ? "errors.asset_scope_changed"
      : (failure ?? (upload.error ? uploadErrorKey(words, upload.error) : undefined)),
    choice,
    run,
    cancel,
    /** For the input. */
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const [file, ...others] = event.target.files ?? [];
      if (file) take(others.length > 0 ? "multiple" : file);
      event.target.value = "";
    },
    /** For the element that takes a drop. */
    dropTarget: {
      onDragOver: (event: DragEvent) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = disabled ? "none" : "copy";
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        take(droppedFile(event.dataTransfer));
      },
    },
  };
}
