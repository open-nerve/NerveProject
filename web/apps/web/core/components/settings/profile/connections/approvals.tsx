/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useRef, useState } from "react";
import type { Approval, ApprovalView } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { renderMoment } from "@nerve/utils";
import { useApprovals, useConnectionService } from "@/hooks/use-connections";
import { bindApproval, captureRequest, closeApproval } from "@/lib/connection-request";
import { sessionGuard } from "@/lib/in-session";
import { Failure, button, panel, field } from "./connection-details";

import { PersonalHandoff, NotificationFacts } from "./handoff";

type Result = "approved" | "refused" | "unknown" | "unavailable" | "finished";
type ReviewProps = { login: string; id: string; removed: string[]; close: (result?: Result) => void };

function ApprovalReview({ login, id, removed, close }: ReviewProps) {
  const { t, language } = useTranslation();
  const service = useConnectionService();
  const [review, setReview] = useState<ApprovalView>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filled, setFilled] = useState(false);
  const password = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const live = useRef(false);
  const finish = useRef(close);
  useEffect(() => {
    finish.current = close;
  }, [close]);
  useEffect(() => {
    const same = sessionGuard();
    let active = true;
    live.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expire = () => {
      if (active && same()) finish.current("unavailable");
    };
    queueMicrotask(async () => {
      if (!active || !same()) return;
      try {
        const view = await service.presentApproval(id);
        if (!active || !same()) return;
        const row = view.approval;
        const remaining = Date.parse(row.expires_at) - Date.now();
        if (
          row.id !== id ||
          (row.status !== "approval_required" && !(row.status === "prepared" && row.handoff)) ||
          (row.handoff &&
            (!["open", "upload", "notifications", "webhook", "invitations"].includes(row.handoff) ||
              row.steps !== 1)) ||
          !view.decision_token ||
          row.steps < 1 ||
          row.changes.length !== row.steps ||
          !(remaining > 0) ||
          bindApproval(login) !== id
        ) {
          expire();
          return;
        }
        timer = setTimeout(expire, Math.min(remaining, 600_000));
        setReview(view);
      } catch {
        expire();
      }
    });
    return () => {
      active = false;
      live.current = false;
      clearTimeout(timer);
    };
  }, [login, id, service]);
  const item = review?.approval;
  const revoked = !!item && removed.includes(item.connection_id);
  useEffect(() => {
    if (revoked) finish.current("unavailable");
    else if (item) back.current?.focus();
  }, [revoked, item]);
  async function decide(allow: boolean) {
    const decision_token = review?.decision_token;
    if (!item || !decision_token || busy || revoked || (allow && item.high_risk && !filled)) return;
    const current = password.current?.value ?? "";
    if (password.current) password.current.value = "";
    setFilled(false);
    setBusy(true);
    setFailed(false);
    const same = sessionGuard();
    const active = () => same() && live.current;
    const valid = () => Date.parse(item.expires_at) > Date.now() && bindApproval(login) === id;
    let verify = allow && item.high_risk;
    try {
      if (!valid()) {
        close("unavailable");
        return;
      }
      const result = verify ? await service.verifyApproval(id, { decision_token, password: current }) : undefined;
      if (!active()) return;
      if (!valid()) {
        close("unavailable");
        return;
      }
      verify = false;
      await service.decideApproval(id, { decision_token, allow, ...(result && { proof: result.proof }) });
      if (!active()) return;
      if (allow && item.handoff && review) {
        if (!valid()) {
          close("unavailable");
          return;
        }
        setReview({ ...review, approval: { ...item, status: "prepared" } });
        setBusy(false);
        return;
      }
      close(allow ? "approved" : "refused");
    } catch {
      if (!active()) return;
      if (!verify) {
        close("unknown");
        return;
      }
      setFailed(true);
      setBusy(false);
    }
  }
  if (!item || revoked) return <p role="status">{t("account_settings.connections.loading")}</p>;
  return (
    <div className={panel} aria-busy={busy}>
      <h3 className="text-16 font-semibold">{t("account_settings.approvals.review")}</h3>
      <p>
        <bdi>{item.application}</bdi> · <bdi>{item.connection}</bdi> · <bdi>{item.workspace}</bdi>
      </p>
      <p>
        <code>{item.tool}</code> · {t("account_settings.connections.deadline")}{" "}
        {renderMoment(item.expires_at, language)}
      </p>
      <p className="text-secondary">
        {item.handoff ? t("account_settings.handoff.check") : t("account_settings.approvals.check")}
      </p>
      <ol className="list-decimal space-y-2 ps-5">
        {item.changes
          .map((text, position) => ({ text, step: position + 1 }))
          .map(({ text, step }) => (
            <li key={step} className="break-words whitespace-pre-wrap">
              <bdi>{text}</bdi>
            </li>
          ))}
      </ol>
      {item.handoff && item.status === "prepared" && review ? (
        <PersonalHandoff view={review} login={login} close={() => close("finished")} />
      ) : (
        <>
          {item.high_risk && (
            <label className="block space-y-2">
              <span>{t("account_settings.approvals.risk")}</span>
              <input
                type="password"
                name="approval-password"
                ref={password}
                autoComplete="current-password"
                className={field}
                maxLength={1024}
                disabled={busy}
                onChange={(e) => setFilled(e.target.value.length > 0)}
              />
            </label>
          )}
          {failed && <Failure>{t("account_settings.approvals.password_failed")}</Failure>}
          <div className="flex flex-wrap gap-3">
            <button
              ref={back}
              type="button"
              className={button}
              value="back-to-list"
              aria-disabled={busy}
              onClick={() => {
                if (!busy) close();
              }}
            >
              {t("account_settings.approvals.back")}
            </button>
            <button
              type="button"
              className={button}
              value="refuse"
              aria-disabled={busy}
              onClick={() => void decide(false)}
            >
              {t("account_settings.approvals.refuse")}
            </button>
            <button
              type="button"
              className={button}
              value="approve"
              aria-disabled={busy}
              disabled={!busy && item.high_risk && !filled}
              onClick={() => void decide(true)}
            >
              {t("account_settings.approvals.approve")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function OperationRow({ item, open }: { item: Approval; open: () => void }) {
  const { t, language } = useTranslation();
  const pending =
    (item.status === "approval_required" || (item.status === "prepared" && item.handoff)) &&
    Date.parse(item.expires_at) > Date.now();
  const status: Record<string, string> = {
    approval_required: pending ? t("account_settings.approvals.waiting") : t("account_settings.approvals.expired"),
    prepared: t("account_settings.approvals.prepared"),
    pending: t("account_settings.approvals.pending"),
    rejected: t("account_settings.approvals.rejected"),
    failed: t("account_settings.approvals.failed"),
    partial: t("account_settings.approvals.partial"),
    ok: t("account_settings.approvals.done"),
    expired: t("account_settings.approvals.expired"),
    unchanged: t("account_settings.approvals.unchanged"),
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-t border-subtle py-2">
      <div className="min-w-0">
        <p>
          <bdi>{item.connection}</bdi> · <code>{item.tool}</code> ·{" "}
          {item.handoff && item.status === "prepared"
            ? t("account_settings.handoff.resume")
            : (status[item.status] ?? t("account_settings.approvals.uncertain"))}{" "}
          ({item.completed}/{item.steps})
        </p>
        <NotificationFacts rows={item.notifications} />
        <p className="text-13 text-secondary">
          {renderMoment(item.created_at, language)}
          {pending && (
            <>
              {" "}
              · {t("account_settings.connections.deadline")} {renderMoment(item.expires_at, language)}
            </>
          )}
        </p>
      </div>
      {pending && (
        <button className={button} type="button" value="open-approval" onClick={open}>
          {item.status === "prepared" ? t("account_settings.handoff.resume") : t("account_settings.approvals.open")}
        </button>
      )}
    </li>
  );
}

export function Approvals({ login, removed }: { login: string; removed: string[] }) {
  const { t } = useTranslation();
  const { data, error, mutate } = useApprovals();
  const [id, select] = useState<string>();
  const [outcome, setOutcome] = useState<Result>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    function locate() {
      captureRequest();
      setOutcome(undefined);
      select(bindApproval(login));
    }
    locate();
    window.addEventListener("hashchange", locate);
    return () => window.removeEventListener("hashchange", locate);
  }, [login]);
  const rows = data?.items.filter((item) => !removed.includes(item.connection_id)) ?? [];
  function close(result?: Result) {
    if (id) closeApproval(id);
    select(undefined);
    setOutcome(result);
    if (result) void mutate();
    if (result !== "unknown" && result !== "unavailable") heading.current?.focus();
  }
  function open(target: string) {
    setOutcome(undefined);
    if (bindApproval(login, target) === target) select(target);
    else setOutcome("unavailable");
  }
  return (
    <section className="space-y-3" aria-labelledby="approval-heading">
      <h2 className="text-16 font-semibold" id="approval-heading" ref={heading} tabIndex={-1}>
        {t("account_settings.approvals.title")}
      </h2>
      {outcome === "approved" && <p role="status">{t("account_settings.approvals.approved")}</p>}
      {outcome === "refused" && <p role="status">{t("account_settings.approvals.refused")}</p>}
      {outcome === "unavailable" && <Failure>{t("account_settings.approvals.unavailable")}</Failure>}
      {outcome === "unknown" && <Failure>{t("account_settings.approvals.unknown")}</Failure>}
      {id ? (
        <ApprovalReview key={id} {...{ id, login, removed, close }} />
      ) : (
        <>
          {error ? (
            <Failure>{t("account_settings.approvals.load_failed")}</Failure>
          ) : (
            data &&
            (rows.length === 0 ? (
              <p className="text-secondary">{t("account_settings.approvals.empty")}</p>
            ) : (
              <ul>
                {rows.map((item) => (
                  <OperationRow item={item} key={item.id} open={() => open(item.id)} />
                ))}
              </ul>
            ))
          )}
          <button type="button" className={button} value="refresh-operations" onClick={() => void mutate()}>
            {t("account_settings.approvals.refresh")}
          </button>
        </>
      )}
    </section>
  );
}
