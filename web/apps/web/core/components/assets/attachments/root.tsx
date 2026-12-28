/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { StoreContext } from "@/hooks/store/store-context";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { errorMessageKey } from "@/lib/error-messages";
import { toFirstNew } from "@/lib/focus";
import { leavesNothing, useLeaveConfirmation } from "@/components/common/leave-guard";
import { useContentUpload } from "@/hooks/use-content-assets";
import { useNextPage } from "@/hooks/use-next-page";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import type { ContentView } from "@/store/asset/content-view";
import type { AttachmentResource } from "@/store/asset/attachment-resource";
import { uploadErrorKey } from "@/lib/upload-errors";
import { AttachmentPicker } from "./picker";
import { AttachmentList } from "./list";
import type { AttachmentRow } from "./item";
import { DeleteAttachmentDialog } from "./delete-dialog";
import { useAskedReads } from "./use-asked-reads";
const uploadFailureKey = (error: unknown) => uploadErrorKey("content_files", error);
/**
 * Tells in a toast of a file that did not come, or was not deleted, once the user signs out: that waits for it, and only
 * the toasts are left on the sign-in page. Until then the page says so itself; and once another account has signed in
 * instead, in another tab, the page they come to is that account's.
 */
function useLateFailure() {
  const { user } = useContext(StoreContext);
  const upload = useRefusalToast("content_files.input.not_saved.upload", uploadFailureKey);
  const removal = useRefusalToast("content_files.input.not_saved.removal");
  return (what: "upload" | "removal", { name }: { name: string }, error: unknown) => {
    if (user.signingOut && !(error instanceof SessionChangedError)) ({ upload, removal })[what](error, { name });
  };
}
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
  const { asking, askingMore, ask } = useAskedReads(resource);
  const list = useRef<HTMLDivElement>(null);
  const nextPage = useNextPage({
    reading: askingMore,
    load: () => ask("more", () => resource.more()),
    onward: toFirstNew(() => list.current?.querySelectorAll("li")),
  });
  const failedLate = useLateFailure();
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
  /** In a toast, as what this stands in may leave the page: the work item is read again after each change to its files. */
  const say = (key: string) => setToast({ type: TOAST_TYPE.SUCCESS, title: t("common.success"), message: t(key) });
  return (
    <div className="space-y-3">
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
          onFailed={(file, error) => failedLate("upload", file, error)}
        />
      )}
      <div className="flex items-center justify-between">
        {/* What is held stays as it is read again: that is said only to the user who asked for it. */}
        <p aria-live="polite" className="text-13 text-secondary">
          {asking || (resource.loading && unread)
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
      <div ref={list}>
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
      </div>
      {resource.nextCursor && (
        <Button
          type="button"
          variant="secondary"
          {...nextPage}
          className="aria-disabled:cursor-default aria-disabled:text-disabled"
        >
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
          remove={(id) =>
            resource
              .remove(id, () => say("content_files.confirmed_delete"))
              .catch((error: unknown) => {
                failedLate("removal", selected, error);
                throw error;
              })
          }
          verify={() => resource.verifyDeletion()}
          onClose={() => setSelection(undefined)}
        />
      )}
    </div>
  );
});
