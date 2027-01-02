/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useId, useRef, useState } from "react";
import type { ConsentChoice, ConsentView } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { panel, button, ConnectionDetails, field } from "./connection-details";
import { Replacement } from "./replacement";

const creationRight = "A.create_workspace";
const creationKeys = ["C.receipt", "C.key", "C.resume", creationRight];
function bootstrap(view: ConsentView, id: string) {
  return view.targets.some((target) => target.id === id && target.rights.includes(creationRight));
}
function creationAvailable(view: ConsentView, id: string) {
  const target = view.targets.find((w) => w.id === id);
  return creationKeys.every((key) => target?.rights.includes(key) && view.rights.some((r) => r.key === key));
}

function eligible(view: ConsentView, choice: ConsentChoice) {
  const target = view.targets.find((w) => w.id === choice.workspace_id);
  const projects =
    target?.projects.filter((project) => choice.all_projects || choice.projects.includes(project.id)) ?? [];
  const allowed = new Set([
    ...(choice.all_projects ? (target?.rights ?? []) : []),
    ...projects.flatMap((p) => p.rights),
  ]);
  return view.rights.filter((right) => {
    if (!allowed.has(right.key)) return false;
    // Selecting each project by hand is still a project-limited grant.
    // Direct role changes remain separate from looking up a new member.
    if (["M.directory", "M.add"].includes(right.key)) return choice.all_projects;
    if (
      ["W.delete", "W.delete_intake", "X.issue", "J.delete", "X.project", "A.delete", "X.workspace"].includes(right.key)
    ) {
      const workspace = ["A.delete", "X.workspace"].includes(right.key);
      return (
        choice.all_projects &&
        (workspace || projects.length > 0) &&
        projects.every((p) => !p.own_only && p.rights.includes("R.issue"))
      );
    }
    if (right.key === "D.delete") return projects.some((p) => !p.own_only && p.rights.includes(right.key));
    if (!["N.mark_all", "N.record", "N.folder", "N.rename"].includes(right.key)) return true;
    return (
      choice.all_projects &&
      projects.length > 0 &&
      projects.every((project) => project.rights.includes(right.key) && (right.key !== "N.record" || !project.own_only))
    );
  });
}

// A preset can only offer writes already available together on at least
// one selected project. A write on one project and resume on another do
// not form a usable permission. Assignments and reparenting stay opt-in.
function collaborativeWrites(view: ConsentView, choice: ConsentChoice) {
  const target = view.targets.find((w) => w.id === choice.workspace_id);
  const ordinary = view.rights.filter((r) => r.daily && !r.elevated);
  const granted = new Set<string>();
  for (const project of target?.projects ?? []) {
    if (!choice.all_projects && !choice.projects.includes(project.id)) continue;
    const projectRights = ordinary.filter((r) => project.rights.includes(r.key));
    const reads = new Set(projectRights.filter((r) => !r.write).map((r) => r.key));
    const writes = new Set(projectRights.filter((r) => r.write).map((r) => r.key));
    if (!reads.has("R.issue") || !reads.has("C.receipt") || !writes.has("C.resume")) continue;
    const actions = ["W.create", "W.update", "W.relate", "D.add"].filter((key) => writes.has(key));
    if (!actions.length) continue;
    granted.add("C.resume");
    for (const action of actions) granted.add(action);
    if (writes.has("W.create") || writes.has("W.update")) {
      for (const permission of ["W.title", "W.description", "W.state", "W.priority", "W.labels", "W.schedule"]) {
        if (writes.has(permission)) granted.add(permission);
      }
    }
  }
  return granted;
}

export function defaults(view: ConsentView) {
  const previous = view.existing.length === 1 ? view.existing[0] : undefined;
  const choice: ConsentChoice = {
    name: previous?.name ?? view.application,
    workspace_id: view.targets[0]?.id ?? "",
    all_projects: false,
    projects: [],
    rights: [],
    snapshot: view.snapshot,
    persistent: false,
    future_read: false,
    keep_existing: false,
    ...(previous && { replace_id: previous.id, replace_version: previous.version }),
  };
  return choice;
}

export function canGrant(view: ConsentView, choice: ConsentChoice) {
  const name = choice.name.trim();
  const validRights = bootstrap(view, choice.workspace_id)
    ? creationAvailable(view, choice.workspace_id) &&
      choice.all_projects &&
      !choice.persistent &&
      !choice.future_read &&
      !choice.projects.length &&
      choice.rights.length === creationKeys.length &&
      creationKeys.every((key) => choice.rights.includes(key))
    : choice.rights.some((key) => key.startsWith("C.")) &&
      choice.rights.some((key) => key.startsWith("R.")) &&
      !choice.rights.includes(creationRight);
  return (
    !!choice.workspace_id &&
    !!name &&
    Array.from(name).length <= 80 &&
    (choice.all_projects || choice.projects.length > 0) &&
    validRights &&
    (!view.existing.length || !!choice.replace_id || (choice.keep_existing && view.multiple)) &&
    !duplicate(view, choice)
  );
}

function duplicate(view: ConsentView, choice: ConsentChoice) {
  const name = choice.name.trim().toLowerCase();
  return view.existing.some((old) => old.id !== choice.replace_id && old.name.trim().toLowerCase() === name);
}

function toggle(keys: string[], key: string) {
  return keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];
}

type Props = { view: ConsentView; choice: ConsentChoice; update: (choice: ConsentChoice) => void };

export function Access({ view, choice, update }: Props) {
  const { t } = useTranslation();
  const target = view.targets.find((w) => w.id === choice.workspace_id);
  const initial = bootstrap(view, choice.workspace_id);
  const available = eligible(view, choice);
  const collaboration = collaborativeWrites(view, choice);
  const [compact, setCompact] = useState(false);
  const [reviewElevated, setReviewElevated] = useState(false);
  const bulk = useRef<HTMLInputElement>(null);
  const selected = available.filter((r) => choice.rights.includes(r.key)).length;
  const sensitive = available.filter((r) => r.elevated && !choice.rights.includes(r.key));

  function selectRights(rights: string[]) {
    setReviewElevated(false);
    update({ ...choice, rights });
  }

  function finishReview(include: boolean) {
    if (include) selectRights(available.map((r) => r.key));
    else setReviewElevated(false);
    bulk.current?.focus();
  }

  function selectAll(checked: boolean) {
    setCompact(false);
    if (!checked) {
      selectRights([]);
      return;
    }
    // Keep personal choices. A bulk click cannot silently opt into an
    // elevated action, persistent access, or a larger project scope.
    selectRights(available.filter((r) => !r.elevated || choice.rights.includes(r.key)).map((r) => r.key));
    setReviewElevated(sensitive.length > 0);
  }

  // Re-select the read-only defaults on any scope change. A write must never silently extend
  // from a project to the entire workspace, or to a newly selected project.
  function choose(scope: Partial<ConsentChoice>, daily = compact, collaborate = false) {
    const next = { ...choice, ...scope };
    const rights = eligible(view, next)
      .filter((right) => !daily || right.daily)
      .filter(
        (right) =>
          !right.elevated &&
          ((!right.write && (right.key.startsWith("C.") || right.key.startsWith("R."))) ||
            (collaborate && collaboration.has(right.key)))
      )
      .map((right) => right.key);
    setReviewElevated(false);
    setCompact(daily);
    update({ ...next, rights });
  }
  if (!target || !view.rights.length) return <p className={panel}>{t("account_settings.connections.unavailable")}</p>;
  return (
    <>
      <section className={panel}>
        <label className="block space-y-2 font-semibold">
          {t("account_settings.connections.workspace")}
          <select
            className={field}
            value={target.id}
            name="workspace_id"
            onChange={(e) =>
              choose({
                workspace_id: e.target.value,
                all_projects: false,
                future_read: false,
                persistent: false,
                projects: [],
              })
            }
          >
            {view.targets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.rights.includes(creationRight)
                  ? t("account_settings.bootstrap.title")
                  : w.name + " (" + w.slug + ")"}
              </option>
            ))}
          </select>
        </label>
        {initial ? (
          <div className="space-y-2">
            <p>{t("account_settings.bootstrap.explain")}</p>
            {creationAvailable(view, target.id) ? (
              <>
                <label className="block">
                  <input
                    type="checkbox"
                    name="bootstrap"
                    checked={choice.all_projects}
                    onChange={(event) =>
                      update({
                        ...choice,
                        all_projects: event.target.checked,
                        projects: [],
                        rights: event.target.checked ? [...creationKeys] : [],
                        future_read: false,
                        persistent: false,
                      })
                    }
                  />{" "}
                  {t("account_settings.bootstrap.confirm")}
                </label>
                <ul className="list-disc ps-5 text-13 text-secondary">
                  {creationKeys.map((key) => (
                    <li key={key}>
                      {view.rights.find((r) => r.key === key)?.label} · <code>{key}</code>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{t("account_settings.connections.unavailable")}</p>
            )}
          </div>
        ) : (
          <fieldset className="min-w-0 space-y-2">
            <legend className="font-medium">{t("account_settings.connections.projects")}</legend>
            <label className="block">
              <input
                type="checkbox"
                name="all_projects"
                checked={choice.all_projects}
                onChange={(e) => choose({ all_projects: e.target.checked, projects: [], future_read: false })}
              />{" "}
              {t("account_settings.connections.all")}
            </label>
            {choice.all_projects && (
              <label className="block ps-4">
                <input
                  name="future_read"
                  type="checkbox"
                  checked={choice.future_read}
                  onChange={(e) => update({ ...choice, future_read: e.target.checked })}
                />{" "}
                {t("account_settings.connections.future")}
              </label>
            )}
            {target.projects.map((p) => (
              <label className="block" key={p.id}>
                <input
                  type="checkbox"
                  name="project"
                  value={p.id}
                  disabled={choice.all_projects}
                  checked={choice.all_projects || choice.projects.includes(p.id)}
                  onChange={() => choose({ projects: toggle(choice.projects, p.id) })}
                />{" "}
                <bdi>
                  {p.name} ({p.identifier})
                </bdi>{" "}
                {p.own_only && t("account_settings.connections.own_only")}
                {(choice.all_projects || choice.projects.includes(p.id)) &&
                  available.some((r) => !p.rights.includes(r.key)) && (
                    <span className="block ps-4 text-13 text-secondary">
                      {t("account_settings.connections.limited")}{" "}
                      {available
                        .filter((r) => p.rights.includes(r.key))
                        .map((r) => r.label)
                        .join(", ") || t("account_settings.connections.none")}
                    </span>
                  )}
              </label>
            ))}
          </fieldset>
        )}
      </section>
      {!initial && (
        <fieldset className={panel}>
          <legend className="font-semibold">{t("account_settings.connections.rights")}</legend>
          <p className="text-13 text-secondary">{t("account_settings.connections.minimum")}</p>
          {view.rights.some((r) => r.key === "C.resume") &&
            available.some((r) => r.write && (r.key.startsWith("W.") || r.key.startsWith("D."))) && (
              <p className="text-13 text-secondary">{t("account_settings.connections.write_dependencies")}</p>
            )}
          {collaboration.size > 0 && (
            <div className="space-y-1 text-13 text-secondary">
              <p>{t("account_settings.connections.collaboration_scope")}</p>
              {collaboration.has("W.schedule") && <p>{t("account_settings.connections.schedule_scope")}</p>}
              {collaboration.has("W.relate") && <p>{t("account_settings.connections.relation_scope")}</p>}
            </div>
          )}
          {available.some((r) => r.daily && r.key.startsWith("R.") && !r.write && !r.elevated) && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} value="daily" onClick={() => choose({}, true)}>
                {t("account_settings.connections.daily")}
              </button>
              {collaboration.size > 0 && (
                <button type="button" className={button} value="collaborate" onClick={() => choose({}, true, true)}>
                  {t("account_settings.connections.collaborate")}
                </button>
              )}
              <button type="button" className={button} value="read-only" onClick={() => choose({}, false)}>
                {t("account_settings.connections.read_only")}
              </button>
            </div>
          )}
          {available.length > 0 && (
            <div className="space-y-2 border-b border-subtle pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    name="select_all_rights"
                    type="checkbox"
                    checked={selected === available.length}
                    ref={(node) => {
                      bulk.current = node;
                      if (node) node.indeterminate = selected > 0 && selected < available.length;
                    }}
                    onChange={(e) => selectAll(e.target.checked)}
                  />
                  {t("account_settings.connections.select_all_rights")}
                </label>
                <span aria-live="polite" className="text-13 text-secondary">
                  {t("account_settings.connections.selected_actions")} {selected} / {available.length}
                </span>
                <button
                  type="button"
                  className={button}
                  value="clear-rights"
                  aria-disabled={!selected}
                  onClick={() => {
                    if (selected) selectRights([]);
                  }}
                >
                  {t("account_settings.connections.clear_rights")}
                </button>
              </div>
              {reviewElevated && sensitive.length > 0 && (
                <div className="space-y-2 rounded border border-subtle p-3 text-13" role="group">
                  <p className="font-medium">{t("account_settings.connections.review_sensitive")}</p>
                  <p className="break-words text-secondary">{sensitive.map((r) => r.label).join(", ")}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={button} value="skip-elevated" onClick={() => finishReview(false)}>
                      {t("account_settings.connections.keep_selection")}
                    </button>
                    <button
                      type="button"
                      className={button}
                      value="include-elevated"
                      onClick={() => finishReview(true)}
                    >
                      {t("account_settings.connections.include_sensitive")} ({sensitive.length})
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {available.map((r) => (
            <label className="flex gap-2" key={r.key}>
              <input
                type="checkbox"
                className="mt-1 shrink-0 self-start"
                name={r.key}
                checked={choice.rights.includes(r.key)}
                onChange={() => selectRights(toggle(choice.rights, r.key))}
              />
              <span>
                <strong>{r.label}</strong> ·{" "}
                {r.write ? t("account_settings.connections.write") : t("account_settings.connections.read")}{" "}
                {r.elevated && t("account_settings.connections.elevated")}
                <span className="block text-13 text-secondary">
                  {r.description} · <code>{r.key}</code>
                </span>
              </span>
            </label>
          ))}
          {!available.length && (choice.all_projects || choice.projects.length > 0) && (
            <p>{t("account_settings.connections.unavailable")}</p>
          )}
        </fieldset>
      )}
    </>
  );
}

export function Destination({ view, choice, update }: Props) {
  const { t } = useTranslation();
  const durationId = useId();
  const oneTime = bootstrap(view, choice.workspace_id);
  const conflict = (choice.keep_existing || !!choice.replace_id) && duplicate(view, choice);
  const previous = view.existing.find((old) => old.id === choice.replace_id);
  return (
    <section className={panel}>
      {!!view.existing.length && (
        <fieldset className="min-w-0 space-y-3">
          <legend className="font-semibold">{t("account_settings.connections.existing")}</legend>
          {view.existing.map((old) => (
            <div key={old.id} className="space-y-2">
              <label className="block">
                <input
                  type="radio"
                  name="replace_id"
                  value={old.id}
                  checked={choice.replace_id === old.id}
                  onChange={() =>
                    update({
                      ...choice,
                      replace_id: old.id,
                      replace_version: old.version,
                      keep_existing: false,
                      name: old.name,
                    })
                  }
                />{" "}
                {t("account_settings.connections.replace")} <bdi>{old.name}</bdi>
              </label>
              <ConnectionDetails connection={old} view={view} />
            </div>
          ))}
          {view.multiple && (
            <label className="block">
              <input
                type="radio"
                name="keep_existing"
                checked={choice.keep_existing}
                onChange={() => {
                  const next = { ...choice, keep_existing: true, name: "" };
                  delete next.replace_id;
                  delete next.replace_version;
                  update(next);
                }}
              />{" "}
              {t("account_settings.connections.keep")}
            </label>
          )}
        </fieldset>
      )}
      <label className="block space-y-2 font-medium">
        {t("account_settings.connections.name")}
        <input
          className={field}
          name="name"
          aria-invalid={conflict}
          autoComplete="off"
          value={choice.name}
          required
          onChange={(e) => update({ ...choice, name: e.target.value })}
        />
      </label>
      {conflict && <p role="status">{t("account_settings.connections.distinct")}</p>}
      <fieldset className="min-w-0 space-y-2">
        <legend className="font-medium">{t("account_settings.connections.duration")}</legend>
        {!oneTime && (
          <label className="block">
            <input
              name="persistent"
              type="checkbox"
              aria-describedby={durationId}
              checked={choice.persistent}
              onChange={(e) => update({ ...choice, persistent: e.target.checked })}
            />{" "}
            {t("account_settings.connections.allow_renewal")}
          </label>
        )}
        <p id={durationId} aria-live="polite" className="text-13 text-secondary">
          {choice.persistent && !oneTime
            ? t("account_settings.connections.persistent")
            : t("account_settings.connections.short")}
        </p>
        {!oneTime && <p className="text-13 text-secondary">{t("account_settings.connections.reauthorize")}</p>}
      </fieldset>
      {previous && <Replacement view={view} previous={previous} choice={choice} />}
    </section>
  );
}
