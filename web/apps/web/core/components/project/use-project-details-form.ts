/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useForm } from "react-hook-form";
// nerve imports
import type { Project } from "@nerve/api-client";
// hooks
import { StoreContext } from "@/hooks/store/store-context";
// lib
import { changedFields, isEmptyChange } from "@/lib/changed-fields";
// local imports
import { useCoverDraft } from "./use-cover-draft";
import { projectDetailsOf, useUpdateProjectDetails, type ProjectDetails } from "./use-update-project-details";

/**
 * The form of a project's general settings, its cover's draft among them, and who may send it: editable while the
 * caller is the project's admin and it is not archived, in the session the page is of. It sends the fields changed
 * since it opened alone, with a cover chosen, and nothing while none is (unchanged); saved, it opens again with nerve's
 * answer. One submission at a time: asked again while it is out, submit sends nothing. It follows nerve's answer while the page is still of the same
 * project, with the cover it sent and the caller's right to it unbroken: lost and given back meanwhile, his answer is
 * of the right he had before (permissionReads). The page is busy until nerve has answered and the page has followed.
 */
export function useProjectDetailsForm(project: Project, workspaceSlug: string) {
  const root = useContext(StoreContext);
  // read from the stores as it is asked, not as the page last rendered: a submission asks it again after each answer
  const canEdit = () => {
    const current = root.projectRoot.project.getProjectById(project.id);
    return (
      root.issue.active &&
      current?.workspace_id === project.workspace_id &&
      !current.archived_at &&
      root.user.permission.can("project.update", workspaceSlug, project.id)
    );
  };
  const editable = canEdit();
  const draft = useCoverDraft(project.id, editable);
  const [opened, setOpened] = useState(() => projectDetailsOf(project));
  const form = useForm<ProjectDetails>({ defaultValues: opened, shouldFocusError: false });
  const changeOf = (details: ProjectDetails) => ({ ...changedFields(opened, details), ...draft.fields() });
  const updateDetails = useUpdateProjectDetails();
  // the submission out, and the page of this project, which another project's or another session's takes the place of
  const out = useRef(false);
  const page = useRef({ mounted: false });
  useLayoutEffect(() => {
    const current = { mounted: true };
    page.current = current;
    return () => {
      current.mounted = false;
    };
  }, [root, project.id, workspaceSlug]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (out.current || !canEdit() || !draft.canSubmit()) return;
    out.current = true;
    const sentFrom = page.current;
    const permission = root.issue.permissionReads.capture();
    const sameCover = draft.capture();
    const current = () =>
      sentFrom.mounted &&
      canEdit() &&
      sameCover() &&
      root.issue.permissionReads.current(permission, project.workspace_id, [project.id], true);
    try {
      await form.handleSubmit(async (details) => {
        const change = changeOf(details);
        if (!current() || !draft.canSubmit() || isEmptyChange(change)) return;
        const saved = await updateDetails(project, workspaceSlug, change, form.setError, current);
        if (!saved || !current()) return;
        draft.saved();
        setOpened(projectDetailsOf(saved));
        form.reset(projectDetailsOf(saved));
      })(event);
    } finally {
      out.current = false;
    }
  };

  return { form, draft, editable, unchanged: isEmptyChange(changeOf(form.watch())), submit };
}
