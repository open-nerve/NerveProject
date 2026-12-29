/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue, IssueCreate, Draft, IssueDraftPayload } from "@nerve/api-client";

import type { IssueFormData, IssueFormField, IssueDescriptionLoadState, IssueFormSubmitOptions } from "./types";
import { useContext, useState } from "react";
import { isUndefined, omitBy, pick } from "lodash-es";
import { useParams } from "react-router";
// Nerve imports
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import type { EIssuesStoreType } from "@nerve/types";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { sessionGuard } from "@/lib/in-session";
import { cycleOptions, moduleOptions } from "@/lib/planning-directory";
import { planningOn, type PlanningDomain } from "@/lib/planning-switch";
import { StoreContext } from "@/hooks/store/store-context";
import { draftInput } from "@/lib/draft-input";
import { imagePlaces } from "@/hooks/editor/verify-images";
import { ContentCopy, CopyUnconfirmedError } from "./content-copy";
import { useRefusedByTitle } from "@/hooks/use-late-refusal";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import { isPlanningPageStoreType, PLANNING_PAGE_DOMAINS } from "@/hooks/planning-page-domains";
import type { IssueActions } from "@/hooks/use-issues-actions";
import { usePlanningListReads } from "@/hooks/use-planning-names";
import type { RootStore } from "@/store/root.store";
// local imports
import { CreateIssueToastActionItems } from "../create-issue-toast-action-items";

type CreateCommandInput = {
  workspaceSlug: string | undefined;
  /** The seed of a seeded draft form; undefined for every other form. */
  draftSeed: IssueDraftPayload | undefined;
  copy: ContentCopy | undefined;
  formScope: () => () => boolean;
  /** The page's creation of what the form gives (createIssueAsGiven), nothing of the page added. */
  createIssue: IssueActions["createIssueAsGiven"];
  descriptionLoadState: IssueDescriptionLoadState;
};

type CreateStartInput = {
  workspaceSlug: string | undefined;
  storeType: EIssuesStoreType;
  /** Whether the form is a new work item's. */
  isNewIssue: boolean;
  /** The project the form opens with. */
  projectId: string | null;
  /** What the form starts with, as its caller gave it. */
  data: IssueFormData | undefined;
};

type PlanningValues = Pick<IssueFormData, "cycle_id" | "module_ids">;

/**
 * Of the cycle and modules a new work item's caller gave (a row's copy, its source's: P7a spec 2.6, 2.7, R15; re-72
 * F8), those that are its options in the project (cycleOptions, moduleOptions, as the store holds the project's lists):
 * none of a domain the project has turned off, nor of one whose list the store does not hold (its read refused: the
 * form then holds none of them, and sends none; the modal keeps what was given until a retry answers). nerve refuses a
 * creation that names any other (planning.cycle_completed, planning.archived).
 */
function givenOptions(root: RootStore, projectId: string, given: PlanningValues): Required<PlanningValues> {
  const project = root.projectRoot.project.getProjectById(projectId);
  const { cycles, modules } = root.planning;
  const on = (domain: PlanningDomain) => !!project && planningOn(project, domain);
  const cycleIds = (on("cycles") && cycleOptions(cycles.getProjectCycleIds(projectId), cycles.getCycleById)) || [];
  const moduleIds =
    (on("modules") && moduleOptions(modules.getProjectModuleIds(projectId), modules.getModuleById)) || [];
  return {
    cycle_id: cycleIds.find((cycle) => !!cycle && cycle.id === given.cycle_id)?.id ?? null,
    module_ids: (given.module_ids ?? []).filter((id) => moduleIds.some((item) => item.id === id)),
  };
}

/**
 * A new work item's form as the modal starts it (P7a spec 2.6, R2, R15; re-72 F2, F7, F8). Before the form mounts its
 * cycle and modules start with those the caller gave and, on a cycle's or a module's page whose creation sent now would
 * join it (joinable), in the page's project, the page's own beside them (the domain's start): merged into the form's
 * default values, so that the form holds them whatever fields it shows, and sends what it holds (useCreateCommand). As
 * it opens with its project it reads the project's two lists of what is not archived, the options; while either is out
 * its fields show loading, holding what was given; then of those it keeps the options (givenOptions), which the form
 * takes as its defaults, not as an edit. Of a list that could not be read its field says why, with a retry where nerve
 * did not refuse it (planningRefusals). A work item's edit and a draft's form start as they are and read nothing here.
 */
export function useCreateStart({ workspaceSlug, storeType, isNewIssue, projectId, data }: CreateStartInput) {
  const root = useContext(StoreContext);
  // the page it was opened on: the user may be on another by now, with what he wrote in it (DialogsOfPlace)
  const address = useParams();
  const [page] = useState({ storeType, address });
  const reads = usePlanningListReads(workspaceSlug, isNewIssue ? (projectId ?? undefined) : undefined);
  const read = { planningLoading: reads.out, planningRefusals: reads.refusals };
  if (!isNewIssue || !projectId) return { data, ...read };
  const given = pick(data ?? {}, ["cycle_id", "module_ids"]);
  const kept = reads.out ? given : givenOptions(root, projectId, given);
  const start = { data: { ...data, ...kept }, ...read };
  if (!isPlanningPageStoreType(page.storeType)) return start;
  const domain = PLANNING_PAGE_DOMAINS[page.storeType];
  const entityID = page.address[domain.param];
  if (!entityID || projectId !== page.address.projectId) return start;
  const planning = { projectID: projectId, entityID };
  if (!domain.joinable(root, planning)) return start;
  return { ...start, data: { ...start.data, ...domain.start(kept, planning) } };
}

/** What came of a command of the form: sent, with nerve's answer to a creation; or not, something it needs missing. */
export type Outcome<T> = { sent: true; response: T } | { sent: false };

/** The modal's create: a work item, or a draft when the form saves one. */
export function useCreateCommand({
  workspaceSlug,
  draftSeed,
  copy,
  formScope,
  createIssue,
  descriptionLoadState,
}: CreateCommandInput) {
  const { t, language } = useTranslation();
  const refusedIssue = useRefusedByTitle("issue");
  const refusedDraft = useRefusedByTitle("draft");
  const draftIssues = useWorkspaceDraftIssues();
  const { getProjectById } = useProject();

  return async (
    payload: IssueFormData,
    is_draft_issue: boolean = false,
    options?: IssueFormSubmitOptions
  ): Promise<Outcome<Issue | Draft>> => {
    if (!workspaceSlug || (!is_draft_issue && !payload.project_id) || descriptionLoadState !== "ready")
      return { sent: false };
    // A seeded draft form submits only its edits; the seed holds the rest, images included.
    const input = draftInput(payload, draftSeed);
    const copying =
      copy && ContentCopy.needed(input.payload.description_html) && draftIssues.canRead(workspaceSlug)
        ? copy
        : undefined;
    if (copying?.blocked) throw new CopyUnconfirmedError();

    const session = sessionGuard();
    const current = formScope();
    const inSession = () => session() && current();
    const refusedCreation = is_draft_issue ? refusedDraft : refusedIssue;
    const projectID = is_draft_issue ? undefined : (payload.project_id ?? undefined);
    const refused = refusedCreation(input.payload.name, { workspaceSlug, projectID }, current, options?.onRefused);
    try {
      let response: Issue | Draft | undefined;
      let lost: string[] = [];
      if (copying) {
        if (!is_draft_issue && !payload.name?.trim()) return { sent: false };
        ({ made: response, lost } = await copying.run(input, !is_draft_issue));
      } else if (is_draft_issue) {
        response = await draftIssues.createIssue(workspaceSlug, input);
      } else if (createIssue) {
        if (!payload.name?.trim()) return { sent: false };
        // The form's cycle and modules go as it shows them: none while empty, or while its project's switch hides them.
        const project = getProjectById(payload.project_id ?? undefined);
        const shows = (domain: PlanningDomain) => !!project && planningOn(project, domain);
        // Each field as the creation sends it; one left undefined is not sent, and nerve fills it in. The project is in the address.
        const fields: { [F in Exclude<IssueFormField, "project_id">]: IssueCreate[F] } = {
          name: payload.name,
          description_html: payload.description_html,
          state_id: payload.state_id || undefined,
          priority: payload.priority,
          assignee_ids: payload.assignee_ids,
          label_ids: payload.label_ids,
          start_date: payload.start_date ?? undefined,
          target_date: payload.target_date ?? undefined,
          parent_id: payload.parent_id ?? undefined,
          cycle_id: (shows("cycles") && payload.cycle_id) || undefined,
          module_ids: shows("modules") && payload.module_ids?.length ? payload.module_ids : undefined,
        };
        response = await createIssue(payload.project_id!, { ...omitBy(fields, isUndefined), name: payload.name });
      }

      if (!inSession()) throw new SessionChangedError();
      if (!response) throw new Error("Missing confirmed work item");
      const { places, total } = imagePlaces(input.payload.description_html ?? "", lost);
      const said = places.length
        ? {
            type: TOAST_TYPE.WARNING as const,
            title: t("common.warning"),
            message: t("content_files.copy.saved_without_images", {
              count: places.length,
              places: new Intl.ListFormat(language).format(places.map(String)),
              total,
            }),
          }
        : {
            type: TOAST_TYPE.SUCCESS as const,
            title: t("success"),
            message: is_draft_issue ? t("draft_created") : t("issue_created_successfully"),
          };
      setToast({
        ...said,
        actionItems: !is_draft_issue && response?.project_id && (
          <CreateIssueToastActionItems workspaceSlug={workspaceSlug} issueId={response.id} />
        ),
      });
      return { sent: true, response };
    } catch (error) {
      refused(error);
      throw error;
    }
  };
}
