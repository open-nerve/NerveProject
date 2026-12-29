/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueFormValues } from "../types";
import { observer } from "mobx-react";
import type { Control } from "react-hook-form";
import { useWatch } from "react-hook-form";
import { useTranslation } from "@nerve/i18n";
import { CycleDropdown } from "@/components/dropdowns/cycle/dropdown";
import { ModuleDropdown } from "@/components/dropdowns/module/dropdown";
import { DirectoryReadError } from "@/components/common/directory-read-error";
import { useProject } from "@/hooks/store/use-project";
import { usePlanningNames, type PlanningListRefusal } from "@/hooks/use-planning-names";
import { setAfter } from "@/lib/set-change";
import { planningOn, type PlanningDomain } from "@/lib/planning-switch";
import { PropertyField } from "./property-field";

type Props = {
  control: Control<IssueFormValues>;
  workspaceSlug: string;
  /** The form's project: its switches turn the fields on, its cycles and modules are their options. */
  projectId: string | null;
  /** Whether the form waits for its project's lists: the fields show loading, holding their values. */
  loading: boolean;
  /** Each of those lists that could not be read: its field says why, with a retry where nerve did not refuse it. */
  refusals?: Partial<Record<PlanningDomain, PlanningListRefusal>>;
};

/**
 * A work item's cycle and modules in its form (P7a spec 2.6, R11): each while the form's project has its domain turned
 * on, by their names, an ended or an archived one too (captioned); the project's lists are read for a name the store
 * does not have (usePlanningNames, R14). A pick changes the form's own value, which is what the form sends: the cycle
 * picked, none for No cycle; the module added to the form's set or taken out of it (setAfter). The values are the
 * form's start (the modal's, before the form mounts), never filled in here; loading while the form waits for its
 * project's lists; under a field, why its list could not be read, with a retry where nerve did not refuse it (the modal
 * holds what it was given of it meanwhile).
 */
export const IssuePlanningFields = observer(function IssuePlanningFields(props: Props) {
  const { control, workspaceSlug, projectId, loading, refusals } = props;
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  const project = getProjectById(projectId ?? undefined);
  const cycleId = useWatch({ control, name: "cycle_id" });
  const moduleIds = useWatch({ control, name: "module_ids" });
  usePlanningNames(workspaceSlug, project?.id, "cycles", cycleId ? [cycleId] : []);
  usePlanningNames(workspaceSlug, project?.id, "modules", moduleIds);
  if (!project) return null;
  /** Why the project's list of the domain could not be read. */
  const refusalOf = (domain: PlanningDomain) => {
    const refusal = refusals?.[domain];
    return refusal && <DirectoryReadError error={refusal.error} retry={refusal.retry} />;
  };
  return (
    <>
      {planningOn(project, "cycles") && (
        <PropertyField control={control} name="cycle_id" footer={refusalOf("cycles")}>
          {({ value, onChange }, refused) => (
            <CycleDropdown
              value={value}
              onChange={onChange}
              projectId={project.id}
              isInitializing={loading}
              placeholder={t("cycle.label", { count: 1 })}
              buttonVariant="border-with-text"
              {...refused}
            />
          )}
        </PropertyField>
      )}
      {planningOn(project, "modules") && (
        <PropertyField control={control} name="module_ids" footer={refusalOf("modules")}>
          {({ value, onChange }, refused) => (
            <ModuleDropdown
              value={value}
              onChange={(change) => onChange(setAfter(value, change))}
              projectId={project.id}
              isInitializing={loading}
              buttonVariant="border-with-text"
              {...refused}
            />
          )}
        </PropertyField>
      )}
    </>
  );
});
