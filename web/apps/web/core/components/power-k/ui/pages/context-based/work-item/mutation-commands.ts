/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Signal } from "lucide-react";
import {
  CyclesOutline,
  DeleteOutline,
  LabelsOutline,
  MembersOutline,
  ModuleOutline,
  StateOutline,
  UserMinusOutline,
  UserPlusOutline,
} from "@makeplane/propel/icons";
import { pageOf } from "@/components/power-k/utils/page";
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { planningOn, type PlanningDomain } from "@/lib/planning-switch";
import type { WorkItemCommandContext } from "./context";
import {
  PowerKWorkItemAssigneesPage,
  PowerKWorkItemCyclePage,
  PowerKWorkItemLabelsPage,
  PowerKWorkItemModulesPage,
  PowerKWorkItemPriorityPage,
  PowerKWorkItemStatePage,
} from "./pages";
import { useWorkItemWrites } from "./writes";

/** Where a work item holds each of the sets a press puts something in or takes it out of. */
const HELD = { labels: "label_ids", assignees: "assignee_ids", modules: "module_ids" } as const;

export function useWorkItemMutationCommands(context: WorkItemCommandContext): TPowerKCommandConfig[] {
  const { root, read, capture } = context;
  const { toggleDeleteIssueModal } = useCommandPalette();
  const change = useWorkItemWrites(context);
  const editable = () => !!read()?.canEdit;
  const deletable = () => !!read()?.canDelete;
  const assigned = !!read()?.issue.assignee_ids.includes(root.rootStore.user.data?.id ?? "");
  /** The work item may be changed and its project's cycles, or its modules, are on (P7c spec 2.5). */
  const planningEditable = (domain: PlanningDomain) => () => {
    const target = read();
    return !!target?.canEdit && planningOn(target.project, domain);
  };
  const cyclesEditable = planningEditable("cycles");
  const modulesEditable = planningEditable("modules");
  // A press puts the label, the person or the module on the work item, or takes off one it has as nerve confirmed it
  // (the page's ticks): a second press before nerve answers does not ask back someone taken off, whom nerve may assign
  // no more.
  const toggle = (set: keyof typeof HELD, value: string) => {
    const held = read()?.issue[HELD[set]];
    if (!held) return;
    return change({ [set]: held.includes(value) ? { remove: [value] } : { add: [value] } });
  };
  return [
    {
      id: "change_work_item_state",
      i18n_title: "power_k.contextual_actions.work_item.change_state",
      icon: StateOutline,
      group: "contextual",
      contextType: "work-item",
      type: "change-page",
      i18n_placeholder: "power_k.page_placeholders.update_work_item_state",
      page: pageOf(PowerKWorkItemStatePage, (stateId) => change({ state_id: stateId })),
      shortcut: "s",
      closeOnSelect: true,
      isEnabled: editable,
      isVisible: editable,
    },
    {
      id: "change_work_item_priority",
      i18n_title: "power_k.contextual_actions.work_item.change_priority",
      icon: Signal,
      group: "contextual",
      contextType: "work-item",
      type: "change-page",
      i18n_placeholder: "power_k.page_placeholders.update_work_item_priority",
      page: pageOf(PowerKWorkItemPriorityPage, (priority) => change({ priority })),
      shortcut: "p",
      closeOnSelect: true,
      isEnabled: editable,
      isVisible: editable,
    },
    {
      id: "change_work_item_assignees",
      i18n_title: "power_k.contextual_actions.work_item.change_assignees",
      icon: MembersOutline,
      group: "contextual",
      contextType: "work-item",
      type: "change-page",
      i18n_placeholder: "power_k.page_placeholders.update_work_item_assignee",
      page: pageOf(PowerKWorkItemAssigneesPage, (memberId) => toggle("assignees", memberId)),
      shortcut: "a",
      closeOnSelect: false,
      isEnabled: editable,
      isVisible: editable,
    },
    {
      id: "assign_work_item_to_me",
      i18n_title: assigned
        ? "power_k.contextual_actions.work_item.unassign_from_me"
        : "power_k.contextual_actions.work_item.assign_to_me",
      icon: assigned ? UserMinusOutline : UserPlusOutline,
      group: "contextual",
      contextType: "work-item",
      type: "action",
      shortcut: "i",
      closeOnSelect: true,
      isEnabled: editable,
      isVisible: editable,
      action: () => {
        const callerId = root.rootStore.user.data?.id;
        return callerId ? toggle("assignees", callerId) : undefined;
      },
    },
    {
      // P7c spec 2.5: its page offers No cycle (null) and the cycles it may join; the cycle it is in sends nothing.
      id: "add_work_item_to_cycle",
      i18n_title: "power_k.contextual_actions.work_item.add_to_cycle",
      icon: CyclesOutline,
      group: "contextual",
      contextType: "work-item",
      type: "change-page",
      i18n_placeholder: "power_k.page_placeholders.update_work_item_cycle",
      page: pageOf(PowerKWorkItemCyclePage, (cycleId) =>
        cycleId === read()?.issue.cycle_id ? undefined : change({ cycle_id: cycleId })
      ),
      modifierShortcut: "shift+c",
      closeOnSelect: true,
      isEnabled: cyclesEditable,
      isVisible: cyclesEditable,
    },
    {
      // P7c spec 2.5: its page offers the modules it may join and the archived ones it is in, and stays open. A pick
      // adds it to one module, or takes it out of one it is in (toggle).
      id: "add_work_item_to_modules",
      i18n_title: "power_k.contextual_actions.work_item.add_to_modules",
      icon: ModuleOutline,
      group: "contextual",
      contextType: "work-item",
      type: "change-page",
      i18n_placeholder: "power_k.page_placeholders.update_work_item_module",
      page: pageOf(PowerKWorkItemModulesPage, (moduleId) => toggle("modules", moduleId)),
      modifierShortcut: "shift+m",
      closeOnSelect: false,
      isEnabled: modulesEditable,
      isVisible: modulesEditable,
    },
    {
      id: "add_work_item_labels",
      i18n_title: "power_k.contextual_actions.work_item.add_labels",
      icon: LabelsOutline,
      group: "contextual",
      contextType: "work-item",
      type: "change-page",
      i18n_placeholder: "power_k.page_placeholders.update_work_item_labels",
      page: pageOf(PowerKWorkItemLabelsPage, (label) => toggle("labels", label.id)),
      shortcut: "l",
      closeOnSelect: false,
      isEnabled: editable,
      isVisible: editable,
    },
    {
      id: "delete_work_item",
      i18n_title: "power_k.contextual_actions.work_item.delete",
      icon: DeleteOutline,
      group: "contextual",
      contextType: "work-item",
      type: "action",
      modifierShortcut: "cmd+backspace",
      closeOnSelect: true,
      isEnabled: deletable,
      isVisible: deletable,
      action: () => {
        if (capture()() && deletable()) toggleDeleteIssueModal(true);
      },
    },
  ];
}
