/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { FC } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { CycleDropdown } from "@/components/dropdowns/cycle/dropdown";
import { ModuleDropdown } from "@/components/dropdowns/module/dropdown";
import { useSetChangesOut } from "@/components/issues/use-set-changes-out";
import { useProject } from "@/hooks/store/use-project";
import { usePlanningNames } from "@/hooks/use-planning-names";
import { planningOn, type PlanningDomain } from "@/lib/planning-switch";
import { RowControl, type RowPropertyProps } from "./row-property";

// A work item's modules and its cycle, among a list's or a board's row properties (P7a spec 2.5, R11, R14, R20): each
// while its display property is on and the row's own project has the domain turned on (a page of many projects, such as
// the member view, has rows of each), read-only while the row cannot be edited. Each control is named by its row; a
// value the planning store cannot name has its project's lists read, once a project for all its rows (R5, R14). A pick
// goes through the page's list actions, which follow it as the page's other writes (a cycle's or a module's page reads
// its progress again): a cycle as itself, a module as the one added or taken out, applied in the work item's turn to
// the set it then holds (R3). The values shown are the ones nerve confirmed (v0 design 7.7).

/** The row's modules, by their names (an archived one captioned); a pick adds the work item to one or takes it out. */
const Modules = observer(function Modules({ issue, disabled, change }: RowPropertyProps) {
  const { workspaceSlug } = useParams();
  usePlanningNames(workspaceSlug, issue.project_id, "modules", issue.module_ids);
  const changing = useSetChangesOut(issue.id);
  return (
    <RowControl>
      <ModuleDropdown
        issueName={issue.name}
        value={issue.module_ids}
        changing={changing}
        onChange={(modules) => change({ modules })}
        projectId={issue.project_id}
        disabled={disabled}
        buttonVariant="border-with-text"
        buttonContainerClassName="truncate max-w-40"
        showTooltip
      />
    </RowControl>
  );
});

/** The row's cycle, by its name and status (an ended or archived one too, captioned); a pick is the cycle itself. */
const CycleOf = observer(function CycleOf({ issue, disabled, change }: RowPropertyProps) {
  const { workspaceSlug } = useParams();
  usePlanningNames(workspaceSlug, issue.project_id, "cycles", issue.cycle_id ? [issue.cycle_id] : []);
  return (
    <RowControl>
      <CycleDropdown
        issueName={issue.name}
        value={issue.cycle_id}
        onChange={(cycleId) => change({ cycle_id: cycleId })}
        projectId={issue.project_id}
        disabled={disabled}
        buttonVariant="border-with-text"
        buttonContainerClassName="truncate max-w-40"
        showTooltip
      />
    </RowControl>
  );
});

/** The property, where the row's own project has the domain turned on. */
const whereOn = (domain: PlanningDomain, Property: FC<RowPropertyProps>) =>
  observer(function RowPlanningProperty(props: RowPropertyProps) {
    const project = useProject().getProjectById(props.issue.project_id);
    return project && planningOn(project, domain) ? <Property {...props} /> : null;
  });
export const RowModules = whereOn("modules", Modules);
export const RowCycle = whereOn("cycles", CycleOf);
