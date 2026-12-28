/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { UseFormSetError } from "react-hook-form";
import type { Project, ProjectUpdate } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// hooks
import { useProject } from "@/hooks/store/use-project";
// lib
import { PROBLEM_MESSAGES } from "@/lib/error-messages";
import { followInSession, sessionGuard } from "@/lib/in-session";
// local imports
import { useProjectRefusal, type ProjectFormField } from "./project-refusal";

/** A project's general settings: the fields of ProjectUpdate its general page edits (M3 design 7.6), its cover aside. */
export type ProjectDetails = Required<
  Pick<ProjectUpdate, "name" | "identifier" | "description" | "network" | "logo_props" | "timezone">
>;

/** A project's general settings as nerve last answered them. */
export const projectDetailsOf = (project: Project): ProjectDetails => ({
  name: project.name,
  identifier: project.identifier,
  description: project.description,
  network: project.network,
  logo_props: project.logo_props,
  timezone: project.timezone,
});

/**
 * Changes a project's general settings (M3 design 2 P3, 7.6). An identifier changed is asked of nerve first
 * (checkProjectIdentifier): one another project of the workspace has is said under it, and nothing is sent. Else the
 * change is sent as it is; nerve's refusal shows under the fields it names (the form's setError), else in a toast
 * (useProjectRefusal), and a change made is said so. Settles once the page has followed the change, which it does only
 * in the session the change was sent in (M3 design 7.1), with the project as nerve answered it; none when none was made.
 */
export function useUpdateProjectDetails(): (
  project: Project,
  workspaceSlug: string,
  change: ProjectUpdate,
  setError: UseFormSetError<ProjectDetails>,
  current: () => boolean
) => Promise<Project | undefined> {
  const { updateProject, checkProjectIdentifier } = useProject();
  const { t } = useTranslation();
  const showRefusal = useProjectRefusal();

  return async (project, workspaceSlug, change, setError, current) => {
    const inSession = sessionGuard();
    const active = () => inSession() && current();
    let answer: Project | undefined;
    const underField = (field: ProjectFormField, message: string) => setError(field, { type: "server", message });
    await followInSession(
      async (): Promise<Project | "identifier_taken" | "retired"> => {
        if (!active()) return "retired";
        if (change.identifier !== undefined && change.identifier !== project.identifier) {
          const { available } = await checkProjectIdentifier(workspaceSlug, change.identifier);
          if (!active()) return "retired";
          if (!available) return "identifier_taken";
        }
        return updateProject(project.id, change);
      },
      {
        done: (outcome) => {
          if (!active() || outcome === "retired") return;
          if (outcome === "identifier_taken") {
            // said as nerve's refusal of an identifier taken is (useProjectRefusal)
            underField("identifier", t(PROBLEM_MESSAGES["project.identifier_taken"]));
            return;
          }
          answer = outcome;
          setToast({
            type: TOAST_TYPE.SUCCESS,
            title: t("toast.success"),
            message: t("project_settings.general.toast.success"),
          });
        },
        failed: (error) => {
          if (active()) showRefusal(error, underField);
        },
      }
    );
    return answer;
  };
}
