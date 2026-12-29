/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useRef } from "react";
import { observer } from "mobx-react";
import { useLocation, useNavigate } from "react-router";
// nerve imports
import type { ViewCreate, ViewUpdate } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { EModalPosition, EModalWidth, ModalCore } from "@nerve/ui";
// hooks
import { useViews } from "@/hooks/store/use-views";
import { useFollowedChange } from "@/hooks/use-followed-change";
import { useFormRefusal } from "@/hooks/use-form-refusal";
// lib
import { changedFields } from "@/lib/changed-fields";
import { DEFAULT_VIEW_DISPLAY, type ViewContent } from "@/lib/views/view-content";
// store
import type { ViewContainer } from "@/store/views/view-container";
// local imports
import { ViewForm, type ViewFormField, type ViewFormValues, type ViewUnderField } from "./form";
import { viewPath } from "./view-paths";

/** The fields of the form under which nerve's refusals show (422 validation_failed); others show in a toast. */
const FIELDS: readonly ViewFormField[] = ["name"];
/**
 * What "Add view" sends of a view's content (P6a spec 2.4, R28; M7/P6b spec 2.11, R8): what it leaves out nerve gives
 * the view (ViewCreate), all of it for a project's. A workspace's own opens as the default views beside it do.
 */
const NEW_CONTENT: Record<ViewContainer["kind"], ViewContent> = {
  project: {},
  workspace: { display_filters: DEFAULT_VIEW_DISPLAY.display_filters },
};
/**
 * What the dialog says once nerve has made a view of each container or changed one (M7/P6b spec 2.11, R29), its keys
 * whole.
 */
const SAYS = {
  project: { create: "project_views.action.create.success", update: "project_views.action.update.success" },
  workspace: { create: "workspace_views.action.create.success", update: "workspace_views.action.update.success" },
} as const;

/** A new view as nerve takes it (ViewCreate): who it is, as the form holds it, and what it keeps besides. */
function creation({ name, description, logo_props }: ViewFormValues, content: ViewContent): ViewCreate {
  return { name, description, logo_props, ...content };
}

/**
 * A change as nerve takes it (ViewUpdate, each field given replacing the view's): the fields changed since the form
 * opened, nothing else, so never the view's filters nor its display, which its page changes (R28).
 */
const changes = (initial: ViewFormValues, values: ViewFormValues): ViewUpdate => changedFields(initial, values);

type Props = {
  isOpen: boolean;
  handleClose: () => void;
  /** The route's workspace. */
  workspaceSlug: string;
  /** Where a new view goes, the route's: a project, or the workspace (one of its own, of no project). */
  container: ViewContainer;
  /** The view to change; none, to make a new one. */
  viewId?: string;
  /** What a new view keeps besides who it is (Save as: its page's); none, what "Add view" gives (NEW_CONTENT). */
  content?: ViewContent;
};

/**
 * The dialog that makes a view of the container, a project's or a workspace's own ("Add view", the empty list's New,
 * create_view, Save as), or changes the view of viewId (P6a spec 2.4, R11, R28, R30; M7/P6b spec 2.11, R14), as M6's
 * dialogs of a cycle and a module: it holds who the view is (its icon, name and description) and nothing else; a new
 * view keeps the content it was given, or "Add view"'s, the container's. It closes only once nerve has made the view or
 * the change, and says so in the container's words, a new view's page then shown; refused, it stays with what it
 * holds, nerve's reason under the name (422) or in a toast. While what it sent is out, nothing closes it (Escape, the
 * backdrop, Cancel); else each does at once, through its handleClose (ModalCore), and an Escape the icon picker or an
 * input method takes is theirs. Its follow-ups are those of the session and the page it was sent from
 * (useFollowedChange): once the dialog has gone with its page (its host's, ViewActionsHost, ProjectLevelModals or the
 * filters' HOC), nerve's late answer reaches the store alone; one that has outlasted the page (DialogsOfPlace) closes
 * and says so, and leaves the user where he has gone. Closed, the dialog gives the focus back to what opened it.
 */
export const CreateUpdateViewModal = observer(function CreateUpdateViewModal(props: Props) {
  const { isOpen, handleClose, workspaceSlug, container, viewId, content = NEW_CONTENT[container.kind] } = props;
  // router
  const navigate = useNavigate();
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { getViewById, create, update } = useViews();
  const showRefusal = useFormRefusal(FIELDS);
  const { busy, send } = useFollowedChange();
  // the page behind the dialog, read as nerve answers
  const { pathname } = useLocation();
  const behind = useRef(pathname);
  useLayoutEffect(() => {
    behind.current = pathname;
  }, [pathname]);
  // derived values
  const editing = viewId !== undefined;
  const view = editing ? getViewById(viewId) : undefined;

  const submit = async (values: ViewFormValues, initial: ViewFormValues, underField: ViewUnderField) => {
    const sentFrom = behind.current;
    await send(
      () =>
        viewId === undefined
          ? create(container, creation(values, content))
          : update(viewId, () => changes(initial, values)),
      {
        done: (answer) => {
          setToast({
            type: TOAST_TYPE.SUCCESS,
            title: t("toast.success"),
            message: t(editing ? SAYS[container.kind].update : SAYS[container.kind].create),
          });
          handleClose();
          if (!editing && behind.current === sentFrom) return navigate(viewPath(workspaceSlug, container, answer.id));
        },
        failed: (error) => showRefusal(error, underField),
      }
    );
  };

  return (
    <ModalCore
      isOpen={isOpen}
      handleClose={busy ? undefined : handleClose}
      position={EModalPosition.TOP}
      width={EModalWidth.XXL}
    >
      <ViewForm view={view} editing={editing} busy={busy} onSubmit={submit} onCancel={handleClose} />
    </ModalCore>
  );
});
