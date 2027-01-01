/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useRef, useState } from "react";
import type { ApprovalView, HandoffResult, HandoffProgress } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { renderMoment } from "@nerve/utils";
import { useConnectionService } from "@/hooks/use-connections";
import { capabilityFailure } from "@/lib/asset-capability";
import { putAsset } from "@/lib/asset-upload";
import { sessionGuard } from "@/lib/in-session";
import { bindApproval } from "@/lib/connection-request";
import { invitationLink } from "@/lib/invitation-link";
import { button, field } from "./connection-details";

export function NotificationFacts({ rows }: { rows?: HandoffProgress[] }) {
  const { t } = useTranslation();
  if (!rows?.length) return null;
  return (
    <div className="space-y-1 text-13">
      {rows.map((row) => (
        <p key={row.kind}>
          <strong>
            {row.kind === "mentions" ? t("account_settings.handoff.mentions") : t("account_settings.handoff.other")}
          </strong>
          {" · "}
          {t("account_settings.handoff.committed")} {row.marked} · {t("account_settings.handoff.batches")} {row.batches}
          {" · "}
          {row.finished ? t("account_settings.handoff.finished") : t("account_settings.handoff.unfinished")}
          {" · "}
          {row.remaining == null ? (
            t("account_settings.handoff.unverified")
          ) : (
            <>
              {t("account_settings.handoff.remaining")} {row.remaining}
            </>
          )}
        </p>
      ))}
      <p className="text-secondary">{t("account_settings.handoff.skipped")}</p>
    </div>
  );
}

type UploadPhase = "prepare" | "transfer" | "confirm";
function Outcome({ result, phase, kind }: { result: HandoffResult; phase?: UploadPhase; kind?: string }) {
  const { t, language } = useTranslation();
  const status: Record<string, string> = {
    secret_created: t("account_settings.handoff.created"),
    secret_rotated: t("account_settings.handoff.rotated"),
    invites_created: t("account_settings.handoff.invites_created"),
    opened: t("account_settings.handoff.opened"),
    bound: t("account_settings.handoff.bound"),
    uploaded: t("account_settings.handoff.uploaded"),
    waiting_comment: t("account_settings.handoff.waiting_comment"),
    ok: t("account_settings.approvals.done"),
    partial: t("account_settings.approvals.partial"),
    failed: t("account_settings.approvals.failed"),
    unchanged: t("account_settings.approvals.unchanged"),
  };
  const { url, expires_at: expiry } = result;
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!expiry) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(expiry) - Date.now()));
    return () => clearTimeout(timer);
  }, [expiry]);
  return (
    <div role="status" className="space-y-2" data-testid="handoff-status" data-status={result.status}>
      <p>
        {result.status === "unknown" && phase
          ? phase === "prepare"
            ? t("account_settings.handoff.prepare_failed")
            : phase === "transfer"
              ? t("account_settings.handoff.transfer_failed")
              : t("account_settings.handoff.confirm_unknown")
          : result.status === "unknown" && kind === "webhook"
            ? t("account_settings.handoff.unknown_secret")
            : result.status === "unknown" && kind === "invitations"
              ? t("account_settings.handoff.unknown_invites")
              : (status[result.status] ?? t("account_settings.approvals.unknown"))}
      </p>
      {kind === "webhook" && result.secret && (
        <label>
          {t("account_settings.handoff.secret")}
          <input
            name="handoff-secret"
            data-testid="handoff-secret"
            type="text"
            autoComplete="off"
            spellCheck={false}
            readOnly
            className={field}
            value={result.secret}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      )}
      {kind === "invitations" &&
        result.invitations?.map((row) => (
          <label className="block" key={row.id}>
            {t("account_settings.handoff.invite")} <bdi>{row.email}</bdi>
            <input
              name="handoff-invite"
              data-testid="handoff-invite"
              type="text"
              autoComplete="off"
              spellCheck={false}
              readOnly
              className={field}
              value={invitationLink(window.location.origin, row)}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
        ))}
      <NotificationFacts rows={result.notifications} />
      {result.status === "opened" &&
        url &&
        expiry &&
        (expired || capabilityFailure(url, expiry) ? (
          <p>{t("account_settings.approvals.expired")}</p>
        ) : (
          <p>
            <button
              type="button"
              data-testid="handoff-link"
              className={button}
              onClick={() => {
                if (!capabilityFailure(url, expiry)) window.open(url, "_blank", "noopener,noreferrer");
              }}
            >
              {t("account_settings.handoff.link")}
            </button>
            {" · "}
            {t("account_settings.connections.deadline")} {renderMoment(expiry, language)}
          </p>
        ))}
    </div>
  );
}

// Only the metadata travels to Nerve. The file, signed capabilities and
// decision token never enter session storage, application state or a cache.
export function PersonalHandoff({ view, login, close }: { view: ApprovalView; login: string; close: () => void }) {
  const service = useConnectionService();
  const { t } = useTranslation();
  const {
    approval: { handoff: kind, id, expires_at: expiry },
    decision_token,
  } = view;
  const transfer = useRef<AbortController | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HandoffResult>();
  const [phase, setPhase] = useState<UploadPhase>();
  const [selected, setSelected] = useState<File>();
  useEffect(() => {
    back.current?.focus();
    return () => transfer.current?.abort();
  }, []);
  async function submit() {
    if (!decision_token || busy || result || transfer.current || (kind === "upload" && !selected)) return;
    const same = sessionGuard();
    const task = new AbortController();
    transfer.current = task;
    const active = () => same() && !task.signal.aborted;
    const valid = () => Date.parse(expiry) > Date.now() && bindApproval(login) === id;
    setBusy(true);
    try {
      if (!valid()) {
        close();
        return;
      }
      if (kind === "upload" && selected) {
        const file = {
          name: selected.name,
          size: selected.size,
          content_type: selected.type || "application/octet-stream",
        };
        setPhase("prepare");
        const first = await service.handoffApproval(id, { decision_token, file });
        if (!active()) return;
        if (!valid() || first.status !== "waiting_upload" || !first.upload) {
          setResult({ status: "unknown" });
          return;
        }
        setPhase("transfer");
        await putAsset(selected, first.upload, task.signal);
        if (active()) setPhase("confirm");
        if (!active()) return;
        if (!valid()) {
          close();
          return;
        }
      }
      const last = await service.handoffApproval(
        id,
        kind === "upload" ? { decision_token, complete: true } : { decision_token }
      );
      if (!active()) return;
      if (!valid()) {
        close();
        return;
      }
      if (
        last.status === "opened" &&
        (kind !== "open" || !last.url || !last.expires_at || capabilityFailure(last.url, last.expires_at))
      ) {
        setResult({ status: "unknown" });
        return;
      }
      if (kind === "webhook") {
        if (!last.secret || !["secret_created", "secret_rotated"].includes(last.status))
          setResult({ status: "unknown" });
        else setResult({ status: last.status, secret: last.secret });
      } else if (kind === "invitations") {
        if (
          last.status !== "invites_created" ||
          !last.invitations?.length ||
          last.invitations.some((row) => !row.email || !row.id || !row.token)
        )
          setResult({ status: "unknown" });
        else setResult({ status: last.status, invitations: last.invitations });
      } else setResult(last);
    } catch {
      if (active()) setResult({ status: "unknown" });
    } finally {
      if (active()) {
        setSelected(undefined);
        setBusy(false);
        back.current?.focus();
      }
    }
  }
  return (
    <div className="space-y-3" aria-busy={busy}>
      {result ? (
        <Outcome result={result} phase={phase} kind={kind} />
      ) : (
        <>
          <p>
            {kind === "webhook"
              ? t("account_settings.handoff.webhook")
              : kind === "invitations"
                ? t("account_settings.handoff.invitations")
                : kind === "upload"
                  ? t("account_settings.handoff.choose")
                  : kind === "open"
                    ? t("account_settings.handoff.private")
                    : t("account_settings.handoff.mark")}
          </p>
          {kind === "upload" && (
            <label className="block">
              {t("account_settings.handoff.file")}
              <input
                type="file"
                className={field}
                name="handoff-file"
                disabled={busy}
                onChange={(event) => setSelected(event.currentTarget.files?.[0])}
              />
            </label>
          )}
          {busy ? (
            <p role="status">{t("account_settings.approvals.pending")}</p>
          ) : (
            <button
              type="button"
              value={"handoff-" + kind}
              className={button}
              disabled={kind === "upload" && !selected}
              onClick={() => void submit()}
            >
              {kind === "webhook"
                ? t("account_settings.handoff.generate")
                : kind === "invitations"
                  ? t("account_settings.handoff.receive")
                  : kind === "upload"
                    ? t("account_settings.handoff.send")
                    : kind === "open"
                      ? t("account_settings.handoff.open")
                      : t("account_settings.handoff.read")}
            </button>
          )}
        </>
      )}
      <button type="button" ref={back} value="finish-handoff" className={button} onClick={close}>
        {t("account_settings.approvals.back")}
      </button>
    </div>
  );
}
