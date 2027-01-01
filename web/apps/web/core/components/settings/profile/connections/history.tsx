/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useRef, useState } from "react";
import type { ConnectionEvent, ConnectionHistoryPage, ConnectionSummary } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { renderMoment } from "@nerve/utils";
import { useConnectionService } from "@/hooks/use-connections";
import { ApiError, isUnanswered } from "@/lib/api-error";
import { sessionGuard } from "@/lib/in-session";
import type { HistoryQuery } from "@/services/connection.service";
import { Failure, panel, field, button } from "./connection-details";

type Props = {
  items: ConnectionSummary[];
  selected: string;
  choose: (id?: string) => void;
};

const outcomes = [
  "claim_accepted",
  "consent",
  "replace",
  "deny",
  "disconnect",
  "exchange",
  "refresh",
  "replay",
  "revoke",
  "invalidated",
  "ok",
  "unchanged",
  "partial",
  "failed",
  "prepared",
  "unknown",
  "approved",
  "refused",
  "replayed",
  "protocol_error",
  "tool_error",
  "rate_limited",
  "cancelled",
  "internal_error",
] as const;
function outcome(event: string) {
  if (event === "timeout") return "request_timeout";
  if (event === "denied") return "request_denied";
  return outcomes.find((key) => key === event) ?? "unknown";
}

function HistoryEntry({ row, items, choose, selected }: Props & { row: ConnectionEvent }) {
  const { t, language } = useTranslation();
  const match = items.find((c) => c.id === row.connection_id);
  const connection = row.connection_id;
  return (
    <li
      className="space-y-1 border-b border-subtle py-3 break-words"
      data-history-event={row.event}
      data-kind={row.kind}
    >
      <div className="flex flex-wrap items-center gap-2 text-secondary">
        <time dateTime={row.created_at}>{renderMoment(row.created_at, language)}</time>
        {connection && (
          <button
            className="text-primary underline disabled:no-underline"
            type="button"
            disabled={connection === selected}
            onClick={() => choose(connection)}
          >
            <bdi>{match ? match.application + " · " + match.name : t("account_settings.history.past")}</bdi> ·{" "}
            {connection.slice(-8)}
          </button>
        )}
      </div>
      <p className="font-medium">
        {t(`account_settings.history.${row.kind}`)} · {t(`account_settings.history.${outcome(row.event)}`)}
      </p>
      {row.tool && (
        <p>
          <code>{row.tool}</code>
          {row.action && (
            <>
              {" "}
              · <code>{row.action}</code>
            </>
          )}
        </p>
      )}
      {row.kind === "step" && (
        <p>
          {t("account_settings.history.step_number")} {row.step} · {t("account_settings.history.affected")}{" "}
          {row.affected}
        </p>
      )}
      {row.request_id && (
        <p className="break-all text-secondary">
          {t("account_settings.history.request")} <code>{row.request_id}</code>
        </p>
      )}
      {row.operation_id && (
        <p className="break-all text-secondary">
          {t("account_settings.history.operation")} <code>{row.operation_id}</code>
        </p>
      )}
    </li>
  );
}

type FailureKind = "denied" | "timeout" | "invalid" | "failed_load";
function classify(error: unknown): FailureKind {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return "denied";
    if (error.status === 400 || error.status === 422) return "invalid";
    if (error.status === 408 || error.status === 504) return "timeout";
  }
  return isUnanswered(error) ? "timeout" : "failed_load";
}

// A keyed page keeps neither a previous connection nor a previous filter
// visible. A request may finish even if the browser ignored its abort.
function Results({
  scope,
  query,
  paginate,
  hasPrevious,
}: {
  scope: Props;
  query: HistoryQuery;
  paginate: (cursor?: string) => void;
  hasPrevious: boolean;
}) {
  const { t, language } = useTranslation();
  const service = useConnectionService();
  const [result, setResult] = useState<ConnectionHistoryPage | FailureKind>();
  useEffect(() => {
    const same = sessionGuard();
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      if (same()) setResult("timeout");
    }, 15000);
    async function load() {
      try {
        const page = await service.history(query, controller.signal);
        if (controller.signal.aborted || !same()) return;
        if (query.connection_id && page.data.some((row) => row.connection_id !== query.connection_id)) {
          setResult("denied");
          return;
        }
        setResult(page);
      } catch (error) {
        if (!controller.signal.aborted && same()) setResult(classify(error));
      } finally {
        clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [query, service]);
  if (!result) return <p role="status">{t("account_settings.connections.loading")}</p>;
  if (typeof result === "string")
    return (
      <Failure>
        <span data-history-error={result}>{t(`account_settings.history.${result}`)}</span>
      </Failure>
    );
  const expired = [query.since, query.until].some(
    (bound) => bound && Date.parse(bound) < Date.parse(result.retention_starts_at)
  );
  return (
    <>
      <p className="text-secondary" data-testid={expired ? "history-expired" : "history-retention"}>
        {expired ? t("account_settings.history.expired") : t("account_settings.history.retained")}{" "}
        {renderMoment(result.retention_starts_at, language)}
      </p>
      {!result.data.length && (
        <p role="status" data-testid="history-empty">
          {t("account_settings.history.empty")}
        </p>
      )}
      <ol>
        {result.data.map((row) => (
          <HistoryEntry key={row.id} {...scope} row={row} />
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {hasPrevious && (
          <button type="button" className={button} onClick={() => paginate()}>
            {t("account_settings.history.back")}
          </button>
        )}
        {result.next_cursor && (
          <button type="button" className={button} onClick={() => paginate(result.next_cursor ?? undefined)}>
            {t("account_settings.history.older")}
          </button>
        )}
      </div>
    </>
  );
}

function localTime(form: FormData, key: string) {
  const raw = String(form.get(key) ?? "");
  return raw ? new Date(raw).toISOString() : undefined;
}

export function ConnectionHistory(scope: Props) {
  const { items, selected, choose } = scope;
  const { t } = useTranslation();
  const [request, setRequest] = useState<{ version: number; query: HistoryQuery; previous: (string | undefined)[] }>({
    version: 0,
    query: { connection_id: selected || undefined },
    previous: [],
  });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [request.version]);
  const current = request.query;
  const paginate = (next?: string) => {
    const previous = next ? [...request.previous, current.cursor] : request.previous.slice(0, -1);
    const cursor = next ?? request.previous.at(-1);
    setRequest({ version: request.version + 1, query: { ...current, cursor }, previous });
  };
  return (
    <section className={panel} data-testid="connection-history">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="text-16 font-semibold">
          {t("account_settings.history.title")}
        </h2>
        <button className={button} value="close-history" type="button" onClick={() => choose()}>
          {t("account_settings.history.close")}
        </button>
      </div>
      <p>{t("account_settings.history.notice")}</p>
      <label className="block">
        {t("account_settings.history.application")}
        <select
          name="history-connection"
          className={field}
          value={selected}
          onChange={(e) => choose(e.currentTarget.value)}
        >
          <option value="">{t("account_settings.history.all")}</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.application} · {item.name} · {item.id.slice(-8)}
            </option>
          ))}
          {selected && !items.some((item) => item.id === selected) && (
            <option value={selected}>
              {t("account_settings.history.past")} · {selected.slice(-8)}
            </option>
          )}
        </select>
      </label>
      <form
        className="grid items-end gap-2 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const query: HistoryQuery = {
            connection_id: selected || undefined,
            request_id: String(form.get("request_id") ?? "").trim() || undefined,
            since: localTime(form, "since"),
            until: localTime(form, "until"),
          };
          setRequest({ version: request.version + 1, query, previous: [] });
        }}
      >
        <label>
          {t("account_settings.history.from")}
          <input className={field} name="since" type="datetime-local" />
        </label>
        <label>
          {t("account_settings.history.until")}
          <input className={field} name="until" type="datetime-local" />
        </label>
        <label>
          {t("account_settings.history.request")}
          <input
            className={field}
            autoComplete="off"
            name="request_id"
            maxLength={36}
            spellCheck={false}
            pattern="[A-Fa-f0-9]{8}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{12}"
          />
        </label>
        <button className={button} type="submit" value="history-apply">
          {t("account_settings.history.search")}
        </button>
      </form>
      <Results
        key={request.version}
        scope={scope}
        query={current}
        paginate={paginate}
        hasPrevious={request.previous.length > 0}
      />
    </section>
  );
}
