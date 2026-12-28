/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { cn } from "@nerve/utils";
import { useTranslation } from "@nerve/i18n";
import { PlainButton } from "@nerve/propel/button";
import { useSessionSWR } from "@/lib/use-session-swr";
import { followInSession } from "@/lib/in-session";
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
import { useNextPage } from "@/hooks/use-next-page";
import { useSending } from "@/hooks/use-sending";
import { DescriptionVersionsDropdown } from "./dropdown";
import { DescriptionVersionsModal } from "./modal";
import type { EditorImages } from "@nerve/editor";

/** Display metadata, not either domain's wire protocol. */
export type DescriptionVersionOption = { id: string; ownerId: string; lastSavedAt: string };
export type TDescriptionVersionEntityInformation = {
  createdAt: Date;
  createdByDisplayName: string;
  id: string;
  isRestoreDisabled: boolean;
};
type Props = {
  images?: EditorImages;
  className?: string;
  entityInformation: TDescriptionVersionEntityInformation;
  scopeKey: string;
  versions: readonly DescriptionVersionOption[] | undefined;
  listError?: unknown;
  retryList: () => Promise<unknown>;
  loadMore?: () => Promise<unknown>;
  readDescription: (versionId: string) => Promise<string>;
  handleRestore: (descriptionHTML: string) => Promise<unknown>;
  projectId?: string;
  workspaceSlug: string;
};
export function DescriptionVersionsRoot(props: Props) {
  return (
    <DescriptionVersionsContent
      key={JSON.stringify([props.scopeKey, props.workspaceSlug, props.projectId, props.entityInformation.id])}
      {...props}
    />
  );
}
const DescriptionVersionsContent = observer(function DescriptionVersionsContent(props: Props) {
  const {
    className,
    entityInformation,
    scopeKey,
    versions,
    listError,
    retryList,
    loadMore,
    readDescription,
    handleRestore,
    projectId,
    workspaceSlug,
  } = props;
  const workspaceID = useWorkspace().getWorkspaceBySlug(workspaceSlug)?.id;
  const { t } = useTranslation();
  const message = useRefusalMessage();
  const [activeId, setActiveId] = useState<string | null>(null);
  const { sending: pending, send } = useSending();
  const [readError, setReadError] = useState<unknown>();
  const {
    data: html,
    error,
    mutate,
  } = useSessionSWR(
    activeId
      ? ["DESCRIPTION_VERSION_HTML", scopeKey, workspaceSlug, projectId ?? "", entityInformation.id, activeId]
      : null,
    (_scope, _ws, _project, _entity, version) => readDescription(version),
    { dedupingInterval: 0 }
  );
  const index = versions?.findIndex((row) => row.id === activeId) ?? -1;
  const selected = index >= 0 ? versions?.[index] : undefined;
  const readList = (read: () => Promise<unknown>) =>
    send(() => {
      setReadError(undefined);
      return followInSession(read, { failed: setReadError });
    });
  const region = useRef<HTMLDivElement>(null);
  const nextPage = useNextPage({
    reading: pending,
    load: () => void (loadMore && readList(loadMore)),
    // the versions are in the menu, closed: to its button, the first here, but where they could not be read
    onward: () => () =>
      region.current?.querySelector('[role="alert"]') ? null : region.current?.querySelector("button"),
  });
  return (
    <>
      {activeId && (
        <DescriptionVersionsModal
          images={props.images}
          key={activeId}
          activeVersionDescription={html}
          activeVersionDetails={selected}
          handleClose={() => setActiveId(null)}
          handleNavigation={(direction) => {
            const next = index + (direction === "prev" ? -1 : 1);
            if (next >= 0 && next < (versions?.length ?? 0)) setActiveId(versions![next]!.id);
          }}
          handleRestore={handleRestore}
          isNextDisabled={index < 0 || index >= (versions?.length ?? 0) - 1}
          isPrevDisabled={index <= 0}
          isOpen
          isRestoreDisabled={entityInformation.isRestoreDisabled}
          projectId={projectId}
          workspaceSlug={workspaceSlug}
          error={error}
          retry={() => mutate()}
        />
      )}
      <div ref={region} className={cn(className)}>
        <DescriptionVersionsDropdown
          workspaceID={workspaceID}
          disabled={!versions?.length}
          entityInformation={entityInformation}
          onVersionClick={setActiveId}
          versions={versions}
        />
        {(readError ?? listError) != null && (
          <div role="alert">
            {message(readError ?? listError)}{" "}
            <button type="button" disabled={pending} onClick={() => void readList(retryList)}>
              {t("common.retry")}
            </button>
          </div>
        )}
        {loadMore && (
          <PlainButton {...nextPage} className="off:cursor-default off:text-disabled">
            {t("common.load_more")}
          </PlainButton>
        )}
      </div>
    </>
  );
});
