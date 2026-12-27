/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { ProfileAvatar } from "@/components/assets/profile-image";
import type { EditorImages, EditorRefApi } from "@nerve/editor";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { ChevronLeftOutline, ChevronRightOutline, CopyOutline } from "@makeplane/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { DescriptionVersionOption } from "./root";
import { followInSession } from "@/lib/in-session";
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
import { EModalPosition, EModalWidth, Loader, ModalCore, ModalTitle } from "@nerve/ui";
import { calculateTimeAgo, cn } from "@nerve/utils";
// components
import { RichTextEditor } from "@/components/editor/rich-text";
// hooks
import { useReadOnlyContent } from "@/hooks/editor/use-read-only-content";
import { useMember } from "@/hooks/store/use-member";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { IconButton } from "@nerve/propel/icon-button";
import { useCopyText } from "@/hooks/use-copy-link";

type Props = {
  images?: EditorImages;
  activeVersionDescription: string | undefined;
  activeVersionDetails: DescriptionVersionOption | undefined;
  handleClose: () => void;
  handleNavigation: (direction: "prev" | "next") => void;
  handleRestore: (descriptionHTML: string) => Promise<unknown>;
  isNextDisabled: boolean;
  isOpen: boolean;
  isPrevDisabled: boolean;
  isRestoreDisabled: boolean;
  projectId: string | undefined;
  workspaceSlug: string;
  error?: unknown;
  retry?: () => Promise<unknown>;
};

export const DescriptionVersionsModal = observer(function DescriptionVersionsModal(props: Props) {
  const {
    activeVersionDescription,
    activeVersionDetails,
    handleClose,
    handleNavigation,
    handleRestore,
    isNextDisabled,
    isPrevDisabled,
    isOpen,
    isRestoreDisabled,
    projectId,
    workspaceSlug,
    error,
    retry,
  } = props;
  const [pending, setPending] = useState(false);
  const [copyPending, setCopyPending] = useState(false);
  const copying = useRef(false);
  const [refusal, setRefusal] = useState<unknown>();
  const sending = useRef(false);
  const active = useRef(false);
  const message = useRefusalMessage();
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const close = () => {
    if (!sending.current) handleClose();
  };
  const restore = async () => {
    if (sending.current || isRestoreDisabled || activeVersionDescription === undefined || !!error) return;
    sending.current = true;
    setPending(true);
    setRefusal(undefined);
    await followInSession(() => handleRestore(activeVersionDescription), {
      done: () => {
        if (active.current) handleClose();
      },
      failed: (reason) => {
        if (active.current) setRefusal(reason);
      },
    });
    sending.current = false;
    if (active.current) setPending(false);
  };
  const retryRead = async () => {
    if (!retry || sending.current) return;
    await followInSession(retry, { failed: () => undefined });
  };
  // refs
  const editorRef = useRef<EditorRefApi>(null);
  // A version goes on taking its author's next saves for a while: its content changes, its id does not.
  useReadOnlyContent(editorRef, activeVersionDescription);
  // store hooks
  const { getUserDetails } = useMember();
  const { getWorkspaceBySlug } = useWorkspace();
  // derived values
  const activeVersionId = activeVersionDetails?.id;
  const workspaceId = getWorkspaceBySlug(workspaceSlug)?.id;
  const versionCreator = activeVersionDetails?.ownerId ? getUserDetails(activeVersionDetails.ownerId) : null;
  // translation
  const { t, language } = useTranslation();
  const copyText = useCopyText();

  const handleCopyMarkdown = async () => {
    if (
      sending.current ||
      copying.current ||
      activeVersionDescription === undefined ||
      error ||
      !editorRef.current?.isEditorReadyToDiscard()
    )
      return;
    copying.current = true;
    setCopyPending(true);
    try {
      await copyText(editorRef.current.getMarkDown(), t("description_versions.markdown_copied"));
    } finally {
      copying.current = false;
      if (active.current) setCopyPending(false);
    }
  };

  if (!workspaceId) return null;

  return (
    <ModalCore isOpen={isOpen} handleClose={close} position={EModalPosition.TOP} width={EModalWidth.XXXXL}>
      <div className="p-4" data-prevent-outside-click>
        <ModalTitle className="sr-only">{t("description_versions.title")}</ModalTitle>
        {/* Header */}
        <div className="flex items-center justify-between gap-2 py-0.5">
          <div className="flex flex-shrink-0 items-center gap-2 text-13">
            <p className="flex items-center gap-1">
              {t("description_versions.edited_by")}
              <span className="flex-shrink-0">
                <ProfileAvatar
                  alt={versionCreator?.display_name || t("common.deactivated_user")}
                  fallback={(versionCreator?.display_name || t("common.deactivated_user"))[0]?.toUpperCase()}
                  size="2xs"
                  source={{ kind: "member", workspaceID: workspaceId, memberID: activeVersionDetails?.ownerId ?? "" }}
                />
              </span>
            </p>
            <p className="flex-shrink-0 text-secondary">
              {calculateTimeAgo(activeVersionDetails?.lastSavedAt ?? "", language)}
            </p>
          </div>
          <div className="flex flex-shrink-0 items-center">
            <button
              type="button"
              aria-label={t("description_versions.previous_version")}
              onClick={() => handleNavigation("prev")}
              className={cn("grid size-6 place-items-center rounded-sm text-secondary transition-colors outline-none", {
                "hover:bg-layer-1": !isPrevDisabled,
                "opacity-50": isPrevDisabled,
              })}
              disabled={isPrevDisabled || pending}
            >
              <ChevronLeftOutline className="size-4" />
            </button>
            <button
              type="button"
              aria-label={t("description_versions.next_version")}
              onClick={() => handleNavigation("next")}
              className={cn("grid size-6 place-items-center rounded-sm text-secondary transition-colors outline-none", {
                "hover:bg-layer-1": !isNextDisabled,
                "opacity-50": isNextDisabled,
              })}
              disabled={isNextDisabled || pending}
            >
              <ChevronRightOutline className="size-4" />
            </button>
          </div>
        </div>
        {/* End header */}
        {/* Version description */}
        <div className="mt-4 pb-4">
          {error != null && (
            <div role="alert">
              {message(error)}{" "}
              <button type="button" onClick={() => void retryRead()}>
                {t("common.retry")}
              </button>
            </div>
          )}
          {activeVersionId && activeVersionDescription !== undefined ? (
            <RichTextEditor
              images={props.images}
              key={activeVersionId}
              editable={false}
              containerClassName="p-0 !pl-0 border-none"
              editorClassName="pl-0"
              id={activeVersionId}
              label={t("description")}
              initialValue={activeVersionDescription}
              projectId={projectId}
              ref={editorRef}
              workspaceId={workspaceId}
              workspaceSlug={workspaceSlug}
            />
          ) : error ? null : (
            <div className="space-y-1">
              <Loader.Item width="300px" height="15px" />
              <Loader.Item width="400px" height="15px" />
              <div className="flex items-center gap-2">
                <Loader.Item width="20px" height="15px" />
                <Loader.Item width="500px" height="15px" />
              </div>
              <div className="flex items-center gap-2">
                <Loader.Item width="20px" height="15px" />
                <Loader.Item width="200px" height="15px" />
              </div>
              <Loader.Item width="300px" height="15px" />
              <Loader.Item width="200px" height="15px" />
            </div>
          )}
        </div>
        {/* End version description */}
        {/* Footer */}
        {refusal !== undefined && <p role="alert">{message(refusal)}</p>}
        <div className="flex items-center justify-between gap-2 border-t-[0.5px] border-subtle pt-4">
          <Tooltip label={t("common.actions.copy_markdown")}>
            <IconButton
              type="button"
              variant="ghost"
              size="base"
              onClick={() => void handleCopyMarkdown()}
              disabled={pending || copyPending || activeVersionDescription === undefined || !!error}
              icon={CopyOutline}
              aria-label={t("common.actions.copy_markdown")}
            />
          </Tooltip>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="lg" onClick={close} disabled={pending}>
              {t("common.cancel")}
            </Button>
            {!isRestoreDisabled && (
              <Button
                variant="primary"
                size="lg"
                disabled={pending || activeVersionDescription === undefined || !!error}
                onClick={() => void restore()}
              >
                {t("common.actions.restore")}
              </Button>
            )}
          </div>
        </div>
        {/* End footer */}
      </div>
    </ModalCore>
  );
});
