/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import {
  AtOutline,
  CalendarOutline,
  CyclesOutline,
  DueDateOutline,
  LabelsOutline,
  MembersOutline,
  ModuleOutline,
  PriorityOutline,
  ProjectsOutline,
  StartDateOutline,
  StateOutline,
  UserOutline,
} from "@makeplane/propel/icons";
import type { Cycle, Label, MemberUser, Module, Project, State } from "@nerve/api-client";
import type { useTranslation } from "@nerve/i18n";
import { Logo } from "@nerve/propel/emoji-icon-picker";
import { CycleGroupIcon, PriorityIcon, StateGroupIcon } from "@nerve/propel/icons";
import type { TFilterConfig, TWorkItemFilterProperty } from "@nerve/types";
import {
  getAssigneeFilterConfig,
  getCreatedAtFilterConfig,
  getCreatedByFilterConfig,
  getCycleFilterConfig,
  getLabelFilterConfig,
  getMentionFilterConfig,
  getModuleFilterConfig,
  getPriorityFilterConfig,
  getProjectFilterConfig,
  getStartDateFilterConfig,
  getStateFilterConfig,
  getStateGroupFilterConfig,
  getSubscriberFilterConfig,
  getTargetDateFilterConfig,
  getUpdatedAtFilterConfig,
} from "@nerve/utils";
import { ProfileAvatar } from "@/components/assets/profile-image";

/** What a list's filters are made of. */
export type FilterSources = {
  t: ReturnType<typeof useTranslation>["t"];
  workspaceID: string;
  /** Whether the page offers a word to add a filter by. */
  offers: (word: TWorkItemFilterProperty) => boolean;
  /** The values there are to pick; undefined, the word is not offered. */
  members: MemberUser[] | undefined;
  states: State[] | undefined;
  labels: Label[] | undefined;
  projects: Project[];
  /** The planning's values, those that an applied filter holds too, whether the project offers the word or not. */
  cycles: Cycle[];
  cyclesOffered: boolean;
  modules: Module[];
  modulesOffered: boolean;
};

const none = ({ t }: Pick<FilterSources, "t">) => ({ id: "none", value: "none", label: t("common.none") });
const me = ({ t }: Pick<FilterSources, "t">) => ({ id: "me", value: "me", label: t("common.filter_options.me") });
const avatarIn = (workspaceID: string) =>
  function MemberAvatar(member: MemberUser) {
    return (
      <ProfileAvatar
        alt={member.display_name}
        fallback={member.display_name?.[0]?.toUpperCase()}
        source={{ kind: "member", workspaceID, memberID: member.id }}
        size="2xs"
      />
    );
  };
/** A value's label: an archived one's name with the caption after it, as the cycle dropdown names one. */
const nameIn =
  ({ t }: Pick<FilterSources, "t">) =>
  ({ name, archived_at }: Pick<Cycle, "name" | "archived_at">) =>
    archived_at ? `${name}, ${t("common.archived")}` : name;

/** A value's label on a page of several projects, each of which may have one of its name: with its project after it. */
const ofProject = ({ projects }: Pick<FilterSources, "projects">) => {
  const names = new Map(projects.map(({ id, name }) => [id, name]));
  return ({ name, project_id }: Pick<State | Label, "name" | "project_id">) =>
    names.size > 1 && names.has(project_id) ? `${name} · ${names.get(project_id)}` : name;
};

type Property = TWorkItemFilterProperty;
/** A word's filter, and what of the page's sources it is made of: it is made again as one of those changes. */
type Making = { of: readonly (keyof FilterSources)[]; make: (sources: FilterSources) => TFilterConfig<Property> };
const madeOf = <K extends keyof FilterSources = never>(
  make: (sources: Pick<FilterSources, K | "t" | "offers">) => TFilterConfig<Property>,
  ...values: K[]
): Making => ({ of: ["t", "offers", ...values], make });

/** Every word a list's filters are added and shown by, in the order they are offered in. */
export const FILTER_CONFIGS: Record<Property, Making> = {
  state_id: madeOf(
    ({ t, states, projects, offers }) =>
      getStateFilterConfig<Property>("state_id")({
        label: t("common.filter_options.fields.state_id"),
        isEnabled: offers("state_id") && states !== undefined,
        filterIcon: StateOutline,
        getOptionIcon: (state) => <StateGroupIcon stateGroup={state.group} color={state.color} />,
        states: states ?? [],
        getOptionLabel: ofProject({ projects }),
      }),
    "states",
    "projects"
  ),
  state_group: madeOf(({ t, offers }) => {
    const names = {
      backlog: t("project_settings.states.groups.backlog"),
      unstarted: t("project_settings.states.groups.unstarted"),
      started: t("project_settings.states.groups.started"),
      completed: t("project_settings.states.groups.completed"),
      cancelled: t("project_settings.states.groups.cancelled"),
    };
    return getStateGroupFilterConfig<Property>("state_group")({
      label: t("common.filter_options.fields.state_group"),
      getOptionLabel: (value) => names[value],
      isEnabled: offers("state_group"),
      filterIcon: StateOutline,
      getOptionIcon: (group) => <StateGroupIcon stateGroup={group} />,
    });
  }),
  assignee_id: madeOf(
    (sources) =>
      getAssigneeFilterConfig<Property>("assignee_id")({
        label: sources.t("common.filter_options.fields.assignee_id"),
        isEnabled: sources.offers("assignee_id") && sources.members !== undefined,
        filterIcon: MembersOutline,
        members: sources.members ?? [],
        additionalOptions: [me(sources), none(sources)],
        getOptionIcon: avatarIn(sources.workspaceID),
      }),
    "members",
    "workspaceID"
  ),
  priority: madeOf(({ t, offers }) => {
    const names = { urgent: t("urgent"), high: t("high"), medium: t("medium"), low: t("low"), none: t("none") };
    return getPriorityFilterConfig<Property>("priority")({
      label: t("common.filter_options.fields.priority"),
      getOptionLabel: (value) => names[value],
      isEnabled: offers("priority"),
      filterIcon: PriorityOutline,
      getOptionIcon: (priority) => <PriorityIcon priority={priority} />,
    });
  }),
  project_id: madeOf(
    ({ t, projects, offers }) =>
      getProjectFilterConfig<Property>("project_id")({
        label: t("common.filter_options.fields.project_id"),
        isEnabled: offers("project_id"),
        filterIcon: ProjectsOutline,
        projects,
        getOptionIcon: (project) => <Logo logo={project.logo_props} size={12} />,
      }),
    "projects"
  ),
  mention_id: madeOf(
    (sources) =>
      getMentionFilterConfig<Property>("mention_id")({
        label: sources.t("common.filter_options.fields.mention_id"),
        isEnabled: sources.offers("mention_id") && sources.members !== undefined,
        filterIcon: AtOutline,
        members: sources.members ?? [],
        additionalOptions: [me(sources)],
        getOptionIcon: avatarIn(sources.workspaceID),
      }),
    "members",
    "workspaceID"
  ),
  subscriber_id: madeOf(
    (sources) =>
      getSubscriberFilterConfig<Property>("subscriber_id")({
        label: sources.t("common.filter_options.subscribers"),
        isEnabled: sources.offers("subscriber_id") && sources.members !== undefined,
        filterIcon: MembersOutline,
        members: sources.members ?? [],
        additionalOptions: [me(sources)],
      }),
    "members"
  ),
  label_id: madeOf(
    (sources) =>
      getLabelFilterConfig<Property>("label_id")({
        label: sources.t("common.filter_options.fields.label_id"),
        isEnabled: sources.offers("label_id") && sources.labels !== undefined,
        filterIcon: LabelsOutline,
        labels: sources.labels ?? [],
        getOptionLabel: ofProject(sources),
        additionalOptions: [none(sources)],
        getOptionIcon: (color) => (
          <span className="flex size-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} />
        ),
      }),
    "labels",
    "projects"
  ),
  cycle_id: madeOf(
    (sources) =>
      getCycleFilterConfig<Property>("cycle_id")({
        label: sources.t("common.filter_options.fields.cycle_id"),
        isEnabled: sources.offers("cycle_id") && sources.cyclesOffered,
        filterIcon: CyclesOutline,
        cycles: sources.cycles,
        getOptionLabel: nameIn(sources),
        additionalOptions: [{ id: "none", value: "none", label: sources.t("cycle.no_cycle") }],
        getOptionIcon: (status) => <CycleGroupIcon cycleGroup={status} className="size-3.5 flex-shrink-0" />,
      }),
    "cycles",
    "cyclesOffered"
  ),
  module_id: madeOf(
    (sources) =>
      getModuleFilterConfig<Property>("module_id")({
        label: sources.t("common.filter_options.fields.module_id"),
        isEnabled: sources.offers("module_id") && sources.modulesOffered,
        filterIcon: ModuleOutline,
        modules: sources.modules,
        getOptionLabel: nameIn(sources),
        additionalOptions: [{ id: "none", value: "none", label: sources.t("module.no_module") }],
        getOptionIcon: () => <ModuleOutline className="size-3.5 flex-shrink-0" />,
      }),
    "modules",
    "modulesOffered"
  ),
  start_date: madeOf(({ t, offers }) =>
    getStartDateFilterConfig<Property>("start_date")({
      label: t("common.filter_options.fields.start_date"),
      isEnabled: offers("start_date"),
      filterIcon: StartDateOutline,
    })
  ),
  target_date: madeOf(({ t, offers }) =>
    getTargetDateFilterConfig<Property>("target_date")({
      label: t("common.filter_options.fields.target_date"),
      isEnabled: offers("target_date"),
      filterIcon: DueDateOutline,
    })
  ),
  created_at: madeOf(({ t, offers }) =>
    getCreatedAtFilterConfig<Property>("created_at")({
      label: t("common.filter_options.fields.created_at"),
      isEnabled: offers("created_at"),
      filterIcon: CalendarOutline,
    })
  ),
  updated_at: madeOf(({ t, offers }) =>
    getUpdatedAtFilterConfig<Property>("updated_at")({
      label: t("common.filter_options.fields.updated_at"),
      isEnabled: offers("updated_at"),
      filterIcon: CalendarOutline,
    })
  ),
  created_by_id: madeOf(
    (sources) =>
      getCreatedByFilterConfig<Property>("created_by_id")({
        label: sources.t("common.filter_options.fields.created_by_id"),
        isEnabled: sources.offers("created_by_id") && sources.members !== undefined,
        filterIcon: UserOutline,
        members: sources.members ?? [],
        additionalOptions: [me(sources)],
        getOptionIcon: avatarIn(sources.workspaceID),
      }),
    "members",
    "workspaceID"
  ),
};
