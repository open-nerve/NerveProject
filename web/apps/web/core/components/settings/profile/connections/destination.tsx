/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useRef, useState } from "react";
import type { ConnectionSummary, DestinationView } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { renderMoment } from "@nerve/utils";
import { useConnectionService } from "@/hooks/use-connections";
import { sessionGuard } from "@/lib/in-session";
import { button, field, panel } from "./connection-details";

function actions(connection: ConnectionSummary) {
  return connection.tools.find((tool) => tool.name === "manage_webhook")?.actions ?? [];
}

// Keep the raw address in one unsaved input. Only the opaque reference may
// be copied into the application. A refresh or account switch discards both.
export function Destination({ connection }: { connection: ConnectionSummary }) {
  const { t } = useTranslation();
  const [item, setItem] = useState<ConnectionSummary>();
  const can = actions(connection);
  if (!can.includes("create") && !can.includes("update")) return null;
  if (item === connection) return <AddressForm connection={item} close={() => setItem(undefined)} />;
  return (
    <button className={button} value="destination" type="button" onClick={() => setItem(connection)}>
      {t("account_settings.destination.title")}
    </button>
  );
}

function AddressForm({ connection, close }: { connection: ConnectionSummary; close: () => void }) {
  const service = useConnectionService();
  const { t, language } = useTranslation();
  const address = useRef<HTMLInputElement>(null);
  const hook = useRef<HTMLInputElement>(null);
  const current = useRef(false);
  const back = useRef<HTMLButtonElement>(null);
  const can = actions(connection);
  const [action, setAction] = useState(can.includes("create") ? "create" : "update");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [view, setView] = useState<DestinationView>();
  useEffect(() => {
    current.current = true;
    address.current?.focus();
    return () => {
      current.current = false;
    };
  }, []);
  useEffect(() => {
    if (!view) return;
    const timer = setTimeout(
      () => {
        setView(undefined);
        setError(true);
      },
      Math.max(0, Date.parse(view.expires_at) - Date.now())
    );
    return () => clearTimeout(timer);
  }, [view]);
  function check() {
    setReady(!!address.current?.value.trim() && (action === "create" || !!hook.current?.value.trim()));
  }
  async function prepare() {
    const url = address.current?.value.trim();
    const ref = hook.current?.value.trim();
    if (!url || busy || view || (action === "update" && !ref)) return;
    const same = sessionGuard();
    const active = () => same() && current.current;
    back.current?.focus();
    setBusy(true);
    setError(false);
    setReady(false);
    if (address.current) address.current.value = "";
    if (hook.current) hook.current.value = "";
    try {
      const fresh = await service.review(connection.id);
      if (!active()) return;
      if (
        fresh.connection.id !== connection.id ||
        fresh.connection.version !== connection.version ||
        !actions(fresh.connection).includes(action) ||
        !fresh.decision_token
      )
        throw new Error();
      const next = await service.prepareDestination(connection.id, {
        version: connection.version,
        decision_token: fresh.decision_token,
        action,
        url,
        ...(action === "update" ? { hook: ref } : {}),
      });
      if (!active()) return;
      if (!(Date.parse(next.expires_at) > Date.now()) || !next.destination_ref.startsWith("dest_")) throw new Error();
      setView(next);
    } catch {
      if (active()) setError(true);
    } finally {
      if (active()) setBusy(false);
    }
  }
  return (
    <section className={panel} aria-label={t("account_settings.destination.title")} aria-busy={busy}>
      {view ? (
        <div role="status" className="space-y-2">
          <p>
            {t("account_settings.destination.share")} {view.domain} · {renderMoment(view.expires_at, language)}
          </p>
          <label>
            {t("account_settings.destination.reference")}
            <input
              type="text"
              autoComplete="off"
              name="destination-ref"
              value={view.destination_ref}
              readOnly
              className={field}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
        </div>
      ) : (
        <>
          <p>{t("account_settings.destination.explain")}</p>
          <label>
            {t("account_settings.destination.purpose")}
            <select
              className={field}
              disabled={busy}
              name="destination-action"
              value={action}
              onChange={(event) => {
                setAction(event.currentTarget.value);
                setReady(event.currentTarget.value === "create" && !!address.current?.value.trim());
              }}
            >
              {can.includes("create") && <option value="create">{t("account_settings.destination.create")}</option>}
              {can.includes("update") && <option value="update">{t("account_settings.destination.update")}</option>}
            </select>
          </label>
          {action === "update" && (
            <label>
              {t("account_settings.destination.target")}
              <input
                ref={hook}
                name="destination-hook"
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                className={field}
                onChange={check}
              />
            </label>
          )}
          <label>
            {t("account_settings.destination.address")}
            <input
              ref={address}
              type="url"
              name="destination-url"
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              className={field}
              onChange={check}
            />
          </label>
          {error && <p role="alert">{t("account_settings.destination.failure")}</p>}
          <button
            className={button}
            type="button"
            value="prepare-destination"
            disabled={!ready || busy}
            onClick={() => void prepare()}
          >
            {busy ? t("account_settings.destination.pending") : t("account_settings.destination.prepare")}
          </button>
        </>
      )}
      <button className={button} type="button" ref={back} value="close-destination" onClick={close}>
        {t("account_settings.destination.close")}
      </button>
    </section>
  );
}
