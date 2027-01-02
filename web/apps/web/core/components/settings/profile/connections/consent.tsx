/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useState, useRef } from "react";
import type { ConsentView } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { renderMoment } from "@nerve/utils";
import { useUser } from "@/hooks/store/user";
import { useConnectionService } from "@/hooks/use-connections";
import { useSession } from "@/lib/auth/use-session";
import { bindRequest, completeRequest, redirectTarget } from "@/lib/connection-request";
import { sessionGuard } from "@/lib/in-session";
import { Access, Destination, defaults, canGrant } from "./choices";
import { Failure, button, panel, field, PrivateView } from "./connection-details";

type Redirect = (url: string) => void;
const leave: Redirect = (url) => window.location.replace(url);

type Presentation = { handle: string; view: ConsentView };
function Consent({ login, redirect, refresh }: { login: string; redirect: Redirect; refresh: () => void }) {
  const { t } = useTranslation();
  const service = useConnectionService();
  const [presentation, setPresentation] = useState<Presentation>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const same = sessionGuard();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    // A presentation rotates the decision token. Strict mode may remove this effect
    // immediately. Start only when this is still the live instance.
    queueMicrotask(async () => {
      if (!active || !same()) return;
      const handle = bindRequest(login);
      if (!handle) {
        setFailed(true);
        return;
      }
      try {
        const view = await service.present(handle);
        if (!active || !same()) return;
        const expire = () => {
          completeRequest(handle);
          setPresentation(undefined);
          setFailed(true);
        };
        const remaining = Date.parse(view.expires_at) - Date.now();
        if (!(remaining > 0)) {
          expire();
          return;
        }
        expiry = setTimeout(expire, Math.min(remaining, 300_000));
        setPresentation({ view, handle });
      } catch {
        if (active && same()) setFailed(true);
      }
    });
    return () => {
      active = false;
      clearTimeout(expiry);
    };
  }, [service, login]);
  if (failed)
    return (
      <>
        <Failure>{t("account_settings.connections.expired")}</Failure>
        <button className={button} type="button" onClick={refresh}>
          {t("account_settings.connections.retry")}
        </button>
        <a className="block underline" href="/settings/connections">
          {t("account_settings.connections.title")}
        </a>
      </>
    );
  if (!presentation) return <p role="status">{t("account_settings.connections.loading")}</p>;
  return <Review {...presentation} login={login} refresh={refresh} redirect={redirect} />;
}

type ReviewProps = Presentation & { login: string; redirect: Redirect; refresh: () => void };
function Review({ view, handle, login, redirect, refresh }: ReviewProps) {
  const { t, language } = useTranslation();
  const service = useConnectionService();
  const { data: user } = useUser();
  const [choice, update] = useState(() => defaults(view));
  const passwordInput = useRef<HTMLInputElement>(null);
  const [entered, setEntered] = useState(false);
  function clearPassword() {
    if (passwordInput.current) passwordInput.current.value = "";
    setEntered(false);
  }
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"verify" | "decision">();
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const elevated = view.rights.some((right) => right.elevated && choice.rights.includes(right.key));
  const ready = canGrant(view, choice) && (!elevated || entered);
  async function decide(allow: boolean) {
    if (busy || failed === "decision" || (allow && !ready)) return;
    setBusy(true);
    const password = passwordInput.current?.value ?? "";
    clearPassword();
    setFailed(undefined);
    const same = sessionGuard();
    const available = () => live.current && same();
    const request = { handle, decision_token: view.decision_token };
    const selected = { ...choice, name: choice.name.trim() };
    let verifying = allow && elevated;
    try {
      if (bindRequest(login) !== handle) throw new Error();
      const result = verifying ? await service.verify({ ...request, choice: selected, password }) : undefined;
      if (!available()) return;
      verifying = false;
      if (bindRequest(login) !== handle) throw new Error();
      const outcome = await service.decide({
        ...request,
        allow,
        ...(allow && { choice: selected }),
        ...(result && { proof: result.proof }),
      });
      if (!available()) return;
      if (bindRequest(login) !== handle) throw new Error();
      completeRequest(handle);
      const target = redirectTarget(outcome.redirect);
      if (!target || new URL(target).origin !== new URL(view.origin).origin) throw new Error();
      redirect(target);
    } catch {
      if (available()) {
        setFailed(verifying ? "verify" : "decision");
        setBusy(false);
      }
    }
  }
  return (
    <>
      <h1 className="text-20 font-semibold">{t("account_settings.connections.request")}</h1>
      <p>
        {t("account_settings.connections.account")} <bdi>{user?.email}</bdi>
      </p>
      <section className={panel}>
        <h2 className="text-16 font-semibold">
          <bdi>{view.application}</bdi> ·{" "}
          {view.verified ? t("account_settings.connections.verified") : t("account_settings.connections.unverified")}
        </h2>
        <p>
          {t("account_settings.connections.origin")} <bdi>{view.origin}</bdi>
        </p>
        <p>
          {t("account_settings.connections.resource")} <bdi>{view.resource}</bdi>
        </p>
        <p className="text-secondary">
          {t("account_settings.connections.scope")} <code>{view.scope}</code>
        </p>
        <p className="text-13 text-secondary">
          {t("account_settings.connections.request_deadline")}{" "}
          <time dateTime={view.expires_at}>{renderMoment(view.expires_at, language)}</time>
        </p>
      </section>
      {failed === "decision" ? (
        <>
          <Failure>{t("account_settings.connections.decision_failed")}</Failure>
          <button type="button" className={button} onClick={refresh}>
            {t("account_settings.connections.retry")}
          </button>
          <a className="block underline" href="/settings/connections">
            {t("account_settings.connections.title")}
          </a>
        </>
      ) : (
        <>
          <fieldset className="min-w-0 space-y-5" disabled={busy}>
            <Access
              view={view}
              choice={choice}
              update={(next) => {
                clearPassword();
                update(next);
              }}
            />
            {!!view.targets.length && !!view.rights.length && (
              <Destination
                view={view}
                choice={choice}
                update={(next) => {
                  clearPassword();
                  update(next);
                }}
              />
            )}
            {elevated && (
              <label className="block space-y-2">
                {t("account_settings.connections.password")}
                <input
                  type="password"
                  name="password"
                  className={field}
                  autoComplete="off"
                  ref={passwordInput}
                  onChange={(e) => setEntered(e.target.value.length > 0)}
                />
              </label>
            )}
          </fieldset>
          {failed === "verify" && <Failure>{t("account_settings.connections.verify_failed")}</Failure>}
          <div className="sticky bottom-0 grid grid-cols-2 gap-3 border-t border-subtle bg-surface-1 py-4">
            <button
              className={button}
              value="deny"
              type="button"
              aria-disabled={busy}
              onClick={() => void decide(false)}
            >
              {t("account_settings.connections.deny")}
            </button>
            <button
              className={button}
              value="allow"
              type="button"
              aria-disabled={busy || !ready}
              disabled={!ready && !busy}
              onClick={() => void decide(true)}
            >
              {t("account_settings.connections.allow")}
            </button>
          </div>
        </>
      )}
    </>
  );
}

export function ConsentPage({ redirect = leave }: { redirect?: Redirect }) {
  const session = useSession();
  const [revision, setRevision] = useState(0);
  if (session.status !== "signed-in" || !session.loginId) return null;
  return (
    <PrivateView>
      <Consent
        key={session.loginId + ":" + revision}
        login={session.loginId}
        redirect={redirect}
        refresh={() => setRevision((value) => value + 1)}
      />
    </PrivateView>
  );
}
