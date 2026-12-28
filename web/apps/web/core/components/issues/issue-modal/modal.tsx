/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// local imports
import { CreateUpdateIssueModalBase } from "./base";
import type { IssueModalMode } from "./mode";
import { IssueModalProvider } from "./provider";

export type IssuesModalProps = { isOpen: boolean; onClose: () => void } & IssueModalMode;

/** The modal of a work item or a draft, opened for one of the uses that IssueModalMode names. */
export const CreateUpdateIssueModal = observer(function CreateUpdateIssueModal(props: IssuesModalProps) {
  if (!props.isOpen) return null;
  return (
    <IssueModalProvider allowedProjectIds={props.kind === "create" ? props.allowedProjectIds : undefined}>
      <CreateUpdateIssueModalBase {...props} />
    </IssueModalProvider>
  );
});
