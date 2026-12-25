/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { when } from "mobx";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { StoreContext } from "@/lib/store-context";
import { errorMessageKey } from "@/lib/error-messages";
import { oneAtATime } from "@/lib/one-at-a-time";
import { leavesNothing, useLeaveConfirmation } from "@/components/common/leave-guard";
import { useContentUpload } from "@/hooks/use-content-assets";
import { useSends } from "@/hooks/use-sends";
import type { ContentView } from "@/store/asset/content-view";
import type { AttachmentResource } from "@/store/asset/attachment-resource";
import { AttachmentPicker } from "./picker";
import { AttachmentList } from "./list";
import type { AttachmentRow } from "./item";
import { DeleteAttachmentDialog } from "./delete-dialog";
export const Attachments = observer(function Attachments({
  view,
  resource,
  readOnly = false,
  onDialogOpened,
  onBusyChange,
}: {
  view: ContentView;
  resource: AttachmentResource;
  readOnly?: boolean;
  onDialogOpened?(): () => void;
  /** Whether a transfer is on the wire; a host that moves or publishes must wait for it. */
  onBusyChange?(busy: boolean): void;
}) {
  const { t } = useTranslation();
  const root = useContext(StoreContext);
  const upload = useContentUpload(readOnly ? undefined : view, "attachment");
  const refresh = useRef<HTMLButtonElement>(null);
  const [selection, setSelection] = useState<{ resource: AttachmentResource; row: AttachmentRow }>();
  // the reads the user has asked for
  const { sending: asked, send } = useSends();
  const [inTurn] = useState(oneAtATime);
  // A file on its way is lost with the page and with the session, which wait for it, or ask first. A leaving inside the
  // app, which ends this section, gives it up unasked.
  const transfer = useMemo(
    () => ({
      held: false,
      get saving() {
        return !!upload?.busy;
      },
    }),
    [upload]
  );
  useLeaveConfirmation(transfer, leavesNothing);
  useEffect(() => {
    void resource.load().catch(() => undefined);
  }, [resource]);
  if (!view.current) return null;
  const selected = selection?.resource === resource ? selection.row : undefined;
  const unread = resource.nextCursor === undefined;
  /** Reads what the user asks for once nothing is being read: it would take the place of a read that is out. */
  const ask = (what: "again" | "more", read: () => Promise<void>) =>
    void send(what, () =>
      inTurn(async () => {
        await when(() => !resource.loading);
        await read();
      })
    ).catch(() => undefined);
  /** In a toast, as what this stands in may leave the page: the work item is read again after each change to its files. */
  const say = (key: string) => setToast({ type: TOAST_TYPE.SUCCESS, title: t("common.success"), message: t(key) });
  return (
    <div className="space-y-3" aria-busy={resource.loading}>
      {upload && (
        <AttachmentPicker
          upload={upload}
          onUploaded={(asset) =>
            resource.afterUpload(asset, () => {
              say("content_files.confirmed_upload");
              // The picker is the next file's: this one shows in the list, once that is read again.
              upload.reset();
            })
          }
          onBusyChange={onBusyChange}
        />
      )}
      <div className="flex items-center justify-between">
        {/* What is held stays as it is read again: that is said only to the user who asked for it. */}
        <p aria-live="polite" className="text-13 text-secondary">
          {asked.size > 0 || (resource.loading && unread)
            ? t("content_files.reading")
            : !unread && resource.rows.length === 0
              ? t("content_files.empty")
              : null}
        </p>
        <Button
          ref={refresh}
          type="button"
          variant="secondary"
          onClick={() => ask("again", () => resource.retryRead())}
        >
          {t("content_files.refresh")}
        </Button>
      </div>
      {resource.error !== undefined && (
        <p role="alert" className="text-13 text-danger-primary">
          {t(errorMessageKey(resource.error))}
        </p>
      )}
      {resource.uncertainIDs.length > 0 && (
        <p className="text-13 text-secondary">{t("content_files.unknown_delete")}</p>
      )}
      <AttachmentList
        rows={resource.rows}
        download={(id) => root.asset.content(view).download(id)}
        remove={
          !readOnly && view.canRemoveAttachment()
            ? (row) => {
                // What has the focus as the dialog opens gets it back, and the row goes with its file.
                refresh.current?.focus();
                setSelection({ resource, row });
              }
            : undefined
        }
      />
      {resource.nextCursor && (
        <Button type="button" variant="secondary" onClick={() => ask("more", () => resource.more())}>
          {t("content_files.more")}
        </Button>
      )}
      {selected && (
        <DeleteAttachmentDialog
          key={selected.id}
          onDialogOpened={onDialogOpened}
          view={view}
          file={selected}
          uncertain={resource.uncertainIDs.includes(selected.id)}
          remove={(id) => resource.remove(id, () => say("content_files.confirmed_delete"))}
          verify={() => resource.verifyDeletion()}
          onClose={() => setSelection(undefined)}
        />
      )}
    </div>
  );
});
