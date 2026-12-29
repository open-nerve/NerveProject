/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { setValueAfterCommit } from "@/hooks/editor/set-value-after-commit";
import { OutOfReach } from "@/components/common/out-of-reach";
import { AutosaveError, PreservedInput, useConfirmedAutosave } from "../../use-confirmed-autosave";
import { useAwaitedFiles, useIssueDetailText } from "@/hooks/issue-detail/use-issue-detail-input";
import type { ContentImages } from "@/hooks/editor/editor-assets";
import { contentImageIDs, hasUnfinishedImage, verifyEditorImages } from "@/hooks/editor/verify-images";
import { observer } from "mobx-react";
// nerve imports
import type { EditorRefApi, TExtensions } from "@nerve/editor";
import { useTranslation } from "@nerve/i18n";
import type { TNameDescriptionLoader } from "@nerve/types";
import { getDescriptionPlaceholderI18n } from "@nerve/utils";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
// local imports
import { RichTextEditor } from "../editor";

export type DescriptionInputHandle = { restore: (confirm: () => Promise<string>) => Promise<void> };
type Props = {
  autosaveRef?: React.Ref<DescriptionInputHandle>;
  images?: ContentImages;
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
  onSubmit: (value: { description_html: string }) => Promise<string>;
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
    projectId,
    setIsSubmitting,
    workspaceSlug,
  } = props;
  const ownedEditorRef = useRef<EditorRefApi>(null);
  const editorRef = givenEditorRef ?? ownedEditorRef;
  const retention = useIssueDetailText("description");
  useAwaitedFiles(retention, !!images?.awaits());
  const { getWorkspaceBySlug } = useWorkspace();
  const workspaceDetails = getWorkspaceBySlug(workspaceSlug);
  const { t } = useTranslation();
  const {
    value: localDescription,
    unsaved,
    change,
    composition,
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
    save: (description_html) => onSubmit({ description_html }),
    prepareSave: prepareSubmit
      ? () => {
          const submit = prepareSubmit();
          return (description_html) => submit({ description_html });
        }
      : undefined,
    status: setIsSubmitting,
    disabled,
    retention,
    unsendable: (input) => (hasUnfinishedImage(input, initialValue ?? "") ? "unfinished" : undefined),
    // Retained image identities are resent only after the current view verifies them (recover below).
    resumesOnEdit: (input) => contentImageIDs(input).length === 0,
    // The editor reads initialValue only as it is built. One not built yet has nothing to replace, and will read it.
    view: {
      show: (html) => setValueAfterCommit(editorRef, html),
      // Turned read-only, the body has nothing under way, whatever the editor that is about to be built anew says.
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
  const unfinished = hasUnfinishedImage(localDescription, initialValue ?? "");
  const recover = async () => {
    // An image still transferring is reported as unfinished below and verified once it finishes.
    if (unfinished) return;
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

  const body = useRef<HTMLDivElement>(null);
  const field = () => body.current?.querySelector('[contenteditable="true"]');

  if (!workspaceDetails) return null;

  return (
    <>
      {/* Verification blocks input without rebuilding the editor, which would end its image transfers. */}
      <OutOfReach when={verifying}>
        <div className="contents" ref={body} {...composition}>
          <RichTextEditor
            key={entityId}
            editable={!disabled && !replacing}
            ref={editorRef}
            images={images}
            id={entityId}
            label={t("description")}
            issueSequenceId={issueSequenceId}
            disabledExtensions={disabledExtensions}
            initialValue={(disabled ? initialValue : localDescription) ?? "<p></p>"}
            workspaceSlug={workspaceSlug}
            workspaceId={workspaceDetails.id}
            projectId={projectId}
            dragDropEnabled
            onChange={change}
            placeholder={(isFocused, isEmpty) => t(getDescriptionPlaceholderI18n(isFocused, isEmpty))}
            containerClassName={containerClassName}
          />
        </div>
      </OutOfReach>
      {unfinished && !disabled && <p role="status">{t("content_files.image.unfinished")}</p>}
      {imageFailure && <p role="alert">{t("content_files.image.unavailable")}</p>}
      {paused && !disabled && (
        <PreservedInput
          reason={paused}
          resume={() => void recover()}
          discard={discard}
          isBusy={verifying}
          field={field}
        />
      )}
      {unsaved && disabled && <p role="status">{t("content_files.input.read_only")}</p>}
      <AutosaveError failure={failure} retry={paused ? undefined : retry} field={field} />
    </>
  );
});
