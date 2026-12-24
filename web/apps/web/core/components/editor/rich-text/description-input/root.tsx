/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { AutosaveError, PreservedInput, useConfirmedAutosave } from "../../use-confirmed-autosave";
import { useIssueDetailText } from "@/hooks/use-issue-detail-input";
import { contentImageIDs, verifyEditorImages } from "@/hooks/editor/verify-images";
import { observer } from "mobx-react";
// nerve imports
import type { EditorImages, EditorRefApi, TExtensions } from "@nerve/editor";
import { useTranslation } from "@nerve/i18n";
import type { TNameDescriptionLoader } from "@nerve/types";
import { getDescriptionPlaceholderI18n } from "@nerve/utils";
// components
import { RichTextEditor } from "@/components/editor/rich-text";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";

export type DescriptionInputHandle = { restore: (confirm: () => Promise<string>) => Promise<void> };
type Props = {
  autosaveRef?: React.Ref<DescriptionInputHandle>;
  images?: EditorImages;
  prepareSubmit?: () => Props["onSubmit"];
  /**
   * @description Container class name, this will be used to add custom styles to the editor container
   */
  containerClassName?: string;
  /**
   * @description Disabled, this will be used to disable the editor
   */
  disabled?: boolean;
  /**
   * @description Disabled extensions, this will be used to disable the extensions in the editor
   */
  disabledExtensions?: TExtensions[];
  /**
   * @description Editor ref, this will be used to imperatively attach editor related helper functions
   */
  editorRef?: React.RefObject<EditorRefApi | null>;
  /**
   * @description Entity ID, this will be used for file uploads and as the unique identifier for the entity
   */
  entityId: string;
  /**
   * @description Initial value, pass the actual description to initialize the editor
   */
  initialValue: string | undefined;
  /**
   * @description Submit handler, the actual function which will be called when the form is submitted; it answers the
   * description as nerve stored it, in the form initialValue has it
   */
  onSubmit: (
    value: {
      description_html: string;
    },
    isMigrationUpdate?: boolean
  ) => Promise<string>;
  /**
   * @description Placeholder, if not provided, the placeholder will be the default placeholder
   */
  placeholder?: string | ((isFocused: boolean, value: string) => string);
  /**
   * @description projectId, if not provided, the entity will be considered as a workspace entity
   */
  projectId?: string;
  /**
   * @description Set is submitting, use it to set the loading state of the form
   */
  setIsSubmitting: (initialValue: TNameDescriptionLoader) => void;
  /**
   * @description Workspace slug, this will be used to get the workspace details
   */
  workspaceSlug: string;
  /**
   * @description Issue sequence id, this will be used to get the issue sequence id
   */
  issueSequenceId?: number;
};

/**
 * @description DescriptionInput component for rich text editor with autosave functionality using debounce
 * The component also makes an API call to save the description on unmount
 */
export function DescriptionInput(props: Props) {
  return (
    <DescriptionInputContent key={JSON.stringify([props.workspaceSlug, props.projectId, props.entityId])} {...props} />
  );
}
const sameDescription = (left: string, right: string) => left === right;
const DescriptionInputContent = observer(function DescriptionInputContent(props: Props) {
  const {
    autosaveRef,
    prepareSubmit,
    containerClassName,
    disabled,
    disabledExtensions,
    editorRef: givenEditorRef,
    images,
    entityId,
    initialValue,
    issueSequenceId,
    onSubmit,
    placeholder,
    projectId,
    setIsSubmitting,
    workspaceSlug,
  } = props;
  const ownedEditorRef = useRef<EditorRefApi>(null);
  const editorRef = givenEditorRef ?? ownedEditorRef;
  const retention = useIssueDetailText("description");
  const { getWorkspaceBySlug } = useWorkspace();
  const workspaceDetails = getWorkspaceBySlug(workspaceSlug);
  const { t } = useTranslation();
  const {
    value: localDescription,
    change,
    failure,
    retry,
    replaceWith,
    replacing,
    paused,
    resume,
    discard,
  } = useConfirmedAutosave({
    initial: initialValue ?? "",
    same: sameDescription,
    // Transient is the editor's own migration: the block identities it gives a stored body as it builds its view, and
    // gives again once rebuilt; anything typed after them is no migration (M8 P5 spec §2.12).
    save: (description_html, isMigrationUpdate) => onSubmit({ description_html }, isMigrationUpdate),
    prepareSave: prepareSubmit
      ? () => {
          const submit = prepareSubmit();
          return (description_html, isMigrationUpdate) => submit({ description_html }, isMigrationUpdate);
        }
      : undefined,
    status: setIsSubmitting,
    disabled,
    retention,
    unsendable: (input) => (contentImageIDs(input).incomplete ? "unfinished" : undefined),
    // Retained image identities are resent only after the current view verifies them (recover below).
    resumesOnEdit: (input) => contentImageIDs(input).ids.length === 0,
    // The editor reads initialValue only as it is built. One not built yet has nothing to replace, and will read it.
    view: {
      // The editor draws its images with flushSync, which React refuses in the commit that brings another's change: the
      // microtask runs once that commit is done, before anything the user does next.
      show: (html) => queueMicrotask(() => editorRef.current?.setEditorValue(html, false)),
      // Read-only, an image without its file is unfinished in the body as it is stored, and nobody is at it.
      replaceable: () => disabled || (editorRef.current?.isEditorReadyToDiscard() ?? true),
    },
  });
  const [verifying, setVerifying] = useState(false);
  const [imageFailure, setImageFailure] = useState(false);
  // What the last committed render showed; a verification that outlives it must not resume newer input.
  const current = useRef({ active: false, html: localDescription, images });
  useLayoutEffect(() => {
    current.current.html = localDescription;
    current.current.images = images;
  }, [localDescription, images]);
  useLayoutEffect(() => {
    const mounted = current.current;
    mounted.active = true;
    return () => {
      mounted.active = false;
    };
  }, []);
  const unfinished = contentImageIDs(localDescription).incomplete;
  const recover = async () => {
    // An image still transferring is reported as unfinished below and verified once it finishes.
    if (verifying || unfinished) return;
    const html = localDescription;
    const live = () => current.current.active && current.current.images === images && current.current.html === html;
    setVerifying(true);
    setImageFailure(false);
    try {
      await verifyEditorImages(images, html);
      if (live()) resume();
    } catch {
      if (live()) setImageFailure(true);
    } finally {
      if (current.current.active) setVerifying(false);
    }
  };

  useImperativeHandle(
    autosaveRef,
    () => ({
      restore: async (confirm) => {
        await replaceWith(confirm);
      },
    }),
    [replaceWith]
  );

  if (!workspaceDetails) return null;

  return (
    <>
      {/* Verification blocks input without rebuilding the editor, which would end its image transfers. */}
      <div className="contents" inert={verifying} aria-busy={verifying}>
        <RichTextEditor
          key={entityId}
          editable={!disabled && !replacing}
          ref={editorRef}
          images={images}
          id={entityId}
          issueSequenceId={issueSequenceId}
          disabledExtensions={disabledExtensions}
          initialValue={(disabled ? initialValue : localDescription) ?? "<p></p>"}
          workspaceSlug={workspaceSlug}
          workspaceId={workspaceDetails.id}
          projectId={projectId}
          dragDropEnabled
          onChange={(_document, description_html, options) => {
            change(description_html, !!options?.isMigrationUpdate);
          }}
          placeholder={placeholder ?? ((isFocused, value) => t(getDescriptionPlaceholderI18n(isFocused, value)))}
          containerClassName={containerClassName}
        />
      </div>
      {unfinished && !disabled && <p role="status">{t("content_files.image.unfinished")}</p>}
      {imageFailure && <p role="alert">{t("content_files.image.unavailable")}</p>}
      {paused && !disabled && (
        <div inert={verifying}>
          <PreservedInput reason={paused} resume={() => void recover()} discard={discard} />
        </div>
      )}
      {paused && disabled && <p role="status">{t("content_files.input.read_only")}</p>}
      <AutosaveError failure={failure} retry={paused ? undefined : retry} />
    </>
  );
});
