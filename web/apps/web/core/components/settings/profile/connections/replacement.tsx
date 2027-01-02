/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useId } from "react";
import type {
  ConnectionSummary,
  ConsentChoice,
  ConsentProject,
  ConsentView,
  ConsentWorkspace,
} from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";

type Props = { view: ConsentView; previous: ConnectionSummary; choice: ConsentChoice };

function projectName(p: ConsentProject) {
  return p.name + " (" + p.identifier + ")";
}

export function Replacement({ view, previous, choice }: Props) {
  const { t } = useTranslation();
  const heading = useId();
  const before = view.targets.find((w) => w.id === previous.workspace_id) ?? previous.effective;
  const after = view.targets.find((w) => w.id === choice.workspace_id);
  if (!after || (!choice.all_projects && !choice.projects.length)) return null;

  const none = t("account_settings.connections.none");
  const unavailable = t("account_settings.connections.unavailable_target");
  const labels = new Map(view.rights.map((right) => [right.key, right.label]));
  const actions = (keys: string[]) => keys.map((key) => labels.get(key) ?? key).join(", ") || none;
  const visibility = (p: ConsentProject) =>
    p.own_only ? t("account_settings.connections.own_only") : t("account_settings.connections.project_visibility");

  function scope(selection: ConnectionSummary | ConsentChoice, target?: ConsentWorkspace) {
    const name = selection.name.trim() || none;
    if (selection.rights.includes("A.create_workspace")) {
      return (
        <>
          <bdi>{name}</bdi> · {t("account_settings.bootstrap.title")}
        </>
      );
    }
    const mode = !selection.all_projects
      ? t("account_settings.connections.selected_projects")
      : selection === previous
        ? t("account_settings.connections.original_all")
        : t("account_settings.connections.all");
    return (
      <>
        <bdi>{name}</bdi> · <bdi>{target ? target.name + " (" + target.slug + ")" : unavailable}</bdi> · {mode} ·{" "}
        {selection.future_read ? t("account_settings.connections.future") : t("account_settings.connections.no_future")}{" "}
        ·{" "}
        {selection.persistent
          ? t("account_settings.connections.renewable")
          : t("account_settings.connections.temporary")}
      </>
    );
  }

  // Compare the stored project set even when both grants say "all". Projects
  // added since the previous consent may be new or have read-only access.
  const sameWorkspace = previous.workspace_id === choice.workspace_id;
  const selected = new Set(choice.projects);
  const projects = after.projects.filter((p) => choice.all_projects || selected.has(p.id));
  const original = new Set(previous.projects);
  const proposed = new Set(projects.map((p) => p.id));
  const names = new Map(before?.projects.map((p) => [p.id, projectName(p)]));
  const added = projects.filter((p) => !sameWorkspace || !original.has(p.id));
  const removed = previous.projects.filter((id) => !sameWorkspace || !proposed.has(id));
  const effective = new Map(previous.effective?.projects.map((p) => [p.id, p]));
  const kept = new Set(choice.rights.filter((key) => previous.rights.includes(key)));
  const changes = projects.map((p) => {
    if (!sameWorkspace || !original.has(p.id)) return null;
    // Only compare actions retained in both grants here. Global additions and
    // removals are listed separately, and effective tools can be narrower.
    const last = effective.get(p.id);
    const gained = p.rights.filter((key) => kept.has(key) && !last?.rights.includes(key));
    const lost = last?.rights.filter((key) => kept.has(key) && !p.rights.includes(key)) ?? [];
    if (last?.own_only === p.own_only && !gained.length && !lost.length) return null;
    return (
      <li key={p.id}>
        <bdi>{projectName(p)}</bdi> · {last ? visibility(last) : none} → {visibility(p)}
        {!!gained.length && (
          <>
            {" "}
            · {t("account_settings.connections.added")} {actions(gained)}
          </>
        )}
        {!!lost.length && (
          <>
            {" "}
            · {t("account_settings.connections.removed")} {actions(lost)}
          </>
        )}
      </li>
    );
  });
  return (
    <section aria-labelledby={heading} className="space-y-2 border-t border-subtle pt-3 break-words">
      <h3 id={heading} className="font-semibold">
        {t("account_settings.connections.replacement")}
      </h3>
      <dl className="grid gap-1 text-13 sm:grid-cols-[minmax(7rem,auto)_1fr] sm:gap-x-4" aria-live="polite">
        <dt>{t("account_settings.connections.ceiling")}</dt>
        <dd>{scope(previous, before)}</dd>
        <dt>{t("account_settings.connections.proposed")}</dt>
        <dd>{scope(choice, after)}</dd>
        <dt>{t("account_settings.connections.added_projects")}</dt>
        <dd>
          <bdi>{added.map(projectName).join(", ") || none}</bdi>
        </dd>
        <dt>{t("account_settings.connections.removed_projects")}</dt>
        <dd>
          <bdi>{removed.map((id) => names.get(id) ?? unavailable).join(", ") || none}</bdi>
        </dd>
        <dt>{t("account_settings.connections.added")}</dt>
        <dd>{actions(choice.rights.filter((key) => !previous.rights.includes(key)))}</dd>
        <dt>{t("account_settings.connections.removed")}</dt>
        <dd>{actions(previous.rights.filter((key) => !choice.rights.includes(key)))}</dd>
        {changes.some(Boolean) && (
          <>
            <dt>{t("account_settings.connections.changed_limits")}</dt>
            <dd>
              <ul>{changes}</ul>
            </dd>
          </>
        )}
      </dl>
      {sameWorkspace && projects.some((p) => original.has(p.id)) && (
        <p className="text-13 text-secondary">{t("account_settings.connections.scope_recheck")}</p>
      )}
    </section>
  );
}
