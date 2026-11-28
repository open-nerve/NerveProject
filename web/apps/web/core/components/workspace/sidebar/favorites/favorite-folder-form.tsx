/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Field, FieldError } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
// nerve imports
import type { Favorite } from "@nerve/api-client";
import { useOutsideClickDetector } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
import { FavoriteFolderIcon } from "@nerve/propel/icons";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// hooks
import { useFavorites } from "@/hooks/store/use-favorites";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { problemCode } from "@/lib/api-error";
import { problemMessageKey } from "@/lib/error-messages";
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";
// store
import type { WorkspaceRef } from "@/store/favorites/favorite-changes";

type Props = {
  /** The route's workspace, whose favorites the folder is of. */
  workspace: WorkspaceRef;
  /** The folder renamed; none for a new one. */
  folder?: Favorite;
  /** Closes the line: once nerve made the change, or the person cancelled it. */
  onClose: () => void;
};

/** The longest name of a folder nerve takes, counted as nerve counts it: in code points (utf8.RuneCountInString). */
const NAME_LIMIT = 255;
/** nerve's refusal of a name another of the caller's folders in the workspace has, in any case. */
const NAME_TAKEN = "navigation.favorite_folder_name_taken";

/**
 * A folder's name, made or changed in the sidebar's line (M7/P7 spec 2.3, R6; D41). On Enter the name is trimmed; a blank
 * one is refused under the field, as is one of more than NAME_LIMIT characters, neither sent; the names taken are
 * nerve's to check, not the page's. Sent through the store's queue, the field is out of use and stays until nerve
 * answers: its refusal of a name taken shows under the field, which keeps the name and takes the focus again
 * (useRefusedFocus); another refusal says so in a toast (useRefusalToast), the field in use again; its answer closes
 * the line and says so, while the tab is in the session it was sent in (followInSession). A rename to the same name
 * sends nothing and closes it. Escape, wherever the focus is (the field out of use has none), and a click outside the
 * line cancel it, but only while nothing is out.
 */
export function FavoriteFolderForm({ workspace, folder, onClose }: Props) {
  // states
  const [name, setName] = useState(folder?.name ?? "");
  /** The key of the message under the field, while it is refused. */
  const [refusal, setRefusal] = useState<string>();
  /** Each refused attempt, which gives the refused field the focus once its message shows. */
  const [attempts, setAttempts] = useState(0);
  const [pending, setPending] = useState(false);
  // store hooks
  const { createFolder, renameFolder } = useFavorites();
  // translation
  const { t } = useTranslation();
  const refusalToast = useRefusalToast();
  // refs
  const line = useRefusedFocus<HTMLFormElement>(attempts);
  const field = useRef<HTMLInputElement>(null);

  // the field has the focus as the line shows, and again once nerve's answer leaves it in use
  useEffect(() => {
    if (!pending) field.current?.focus();
  }, [pending]);

  // Escape cancels the line while nothing is out
  useEffect(() => {
    if (pending) return;
    const cancelled = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", cancelled);
    return () => document.removeEventListener("keydown", cancelled);
  }, [pending, onClose]);
  // so does a click outside it
  useOutsideClickDetector(line, onClose, false, !pending);

  const refuse = (key: string) => {
    setRefusal(key);
    setAttempts((count) => count + 1);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (trimmed === "") return refuse("folder_name_cannot_be_empty");
    if ([...trimmed].length > NAME_LIMIT) return refuse("favorite_folder.name_too_long");
    if (folder && trimmed === folder.name) return onClose();
    setPending(true);
    void followInSession<unknown>(
      () => (folder ? renameFolder(workspace, folder.id, trimmed) : createFolder(workspace, trimmed)),
      {
        done: () => {
          const said = folder ? "favorite_updated_successfully" : "favorite_created_successfully";
          setToast({ type: TOAST_TYPE.SUCCESS, title: t("success"), message: t(said) });
          onClose();
        },
        failed: (error) => {
          setPending(false);
          if (problemCode(error) === NAME_TAKEN) refuse(problemMessageKey(NAME_TAKEN));
          else refusalToast(error);
        },
      }
    );
  };

  return (
    <form ref={line} onSubmit={submit} className="flex items-start gap-1.5 px-2 py-[1px]">
      <FavoriteFolderIcon className="mt-2 size-4 flex-shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <Field name="name" invalid={refusal !== undefined}>
          <InputGroup size="2xl">
            <Input
              ref={field}
              size="2xl"
              name="name"
              value={name}
              disabled={pending}
              placeholder={t("new_folder")}
              aria-label={t("aria_labels.projects_sidebar.enter_folder_name")}
              onChange={(event) => {
                setName(event.target.value);
                setRefusal(undefined);
              }}
            />
          </InputGroup>
          {refusal !== undefined && (
            <FieldError match size="lg">
              {t(refusal)}
            </FieldError>
          )}
        </Field>
      </div>
    </form>
  );
}
