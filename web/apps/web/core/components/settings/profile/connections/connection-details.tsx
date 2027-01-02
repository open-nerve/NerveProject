/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { ConnectionSummary, ConsentView } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { renderMoment } from "@nerve/utils";

export const panel = "min-w-0 space-y-3 rounded-lg border border-subtle bg-canvas p-4";
export const button =
  "rounded-md border border-strong px-4 py-2 font-medium text-primary hover:bg-surface-1 focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";
export const field =
  "block w-full rounded-md border border-strong bg-canvas px-3 py-2 text-primary focus-visible:outline-2";

// A browser can freeze a document in its back/forward cache. Drop its active
// choices and proof material before freezing, then request a fresh review.
export function PrivateView({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const hide = () => flushSync(() => setVisible(false));
    const show = () => setVisible(true);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
    };
  }, []);
  return visible ? children : null;
}

export function Failure({ children }: { children: ReactNode }) {
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => alert.current?.focus(), []);
  return (
    <p
      className="rounded-md border border-danger-subtle p-3 text-danger-primary"
      ref={alert}
      tabIndex={-1}
      role="alert"
    >
      {children}
    </p>
  );
}

export function ConnectionDetails({ connection, view }: { connection: ConnectionSummary; view?: ConsentView }) {
  const { t, language } = useTranslation();
  const active = connection.effective;
  const bootstrap = connection.rights.includes("A.create_workspace");
  const target = view?.targets.find((w) => w.id === connection.workspace_id) ?? active;
  const label = (key: string) => view?.rights.find((right) => right.key === key)?.label ?? key;
  const unavailable = t("account_settings.connections.unavailable_target");
  const projectNames = connection.projects.map((id) => {
    const project = target?.projects.find((p) => p.id === id);
    return project ? project.name + " (" + project.identifier + ")" : unavailable;
  });
  return (
    <>
      <h3 className="font-medium">{t("account_settings.connections.effective")}</h3>
      {active && (
        <div className="space-y-1 text-13">
          <p>
            <bdi>{bootstrap ? t("account_settings.bootstrap.title") : active.name + " (" + active.slug + ")"}</bdi>{" "}
            {active.rights.map(label).join(", ")}
          </p>
          <ul className="list-disc ps-5">
            {active.projects.map((project) => (
              <li key={project.id}>
                <bdi>
                  {project.name} ({project.identifier})
                </bdi>{" "}
                {project.own_only && t("account_settings.connections.own_only")} ·{" "}
                {project.rights.map(label).join(", ")}
              </li>
            ))}
          </ul>
        </div>
      )}
      <h3 className="font-medium">{t("account_settings.connections.tools")}</h3>
      {connection.tools.length ? (
        <ul className="space-y-2 text-13">
          {connection.tools.map((tool) => (
            <li key={tool.name}>
              <code className="text-primary">{tool.name}</code>
              <p>{tool.description}</p>
              {tool.actions.length > 0 && (
                <p className="text-secondary">
                  {t("account_settings.connections.actions")} · <bdi>{tool.actions.join(", ")}</bdi>
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {connection.unavailable_reason === "service_disabled"
            ? t("account_settings.connections.service_disabled")
            : connection.unavailable_reason === "insufficient_access"
              ? t("account_settings.connections.insufficient_access")
              : t("account_settings.connections.inactive")}
        </p>
      )}
      <h3 className="font-medium">{t("account_settings.connections.ceiling")}</h3>
      <dl className="grid gap-1 text-13 text-secondary sm:grid-cols-[minmax(7rem,auto)_1fr] sm:gap-x-4">
        <dt>{t("account_settings.connections.workspace")}</dt>
        <dd>
          <bdi>
            {bootstrap
              ? t("account_settings.bootstrap.title")
              : target
                ? target.name + " (" + target.slug + ")"
                : unavailable}
          </bdi>
        </dd>
        {bootstrap ? (
          <>
            <dt>{t("account_settings.connections.scope")}</dt>
            <dd>{t("account_settings.bootstrap.explain")}</dd>
          </>
        ) : (
          <>
            <dt>{t("account_settings.connections.projects")}</dt>
            <dd>
              {connection.all_projects ? (
                t("account_settings.connections.original_all")
              ) : (
                <bdi>{projectNames.join(", ")}</bdi>
              )}{" "}
              {connection.future_read && t("account_settings.connections.future")}
            </dd>
          </>
        )}
        <dt>{t("account_settings.connections.rights")}</dt>
        <dd>{connection.rights.map(label).join(", ")}</dd>
        <dt>{t("account_settings.connections.duration")}</dt>
        <dd>
          {connection.persistent
            ? t("account_settings.connections.persistent")
            : t("account_settings.connections.short")}
        </dd>
        <dt>{t("account_settings.connections.created")}</dt>
        <dd>{renderMoment(connection.created_at, language)}</dd>
        <dt>{t("account_settings.connections.used")}</dt>
        <dd>
          {connection.last_used_at
            ? renderMoment(connection.last_used_at, language)
            : t("account_settings.connections.never")}
        </dd>
        <dt>{t("account_settings.connections.expires")}</dt>
        <dd>{renderMoment(connection.expires_at, language)}</dd>
      </dl>
    </>
  );
}
