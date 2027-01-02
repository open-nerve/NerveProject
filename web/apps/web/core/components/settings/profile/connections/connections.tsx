/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState, useEffect, useRef } from "react";
import type { ConnectionSummary, ConnectionView } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { useUser } from "@/hooks/store/user";
import { useConnectionService, useConnections } from "@/hooks/use-connections";
import { useSession } from "@/lib/auth/use-session";
import { sessionGuard } from "@/lib/in-session";
import { ConnectionHistory } from "./history";
import { Approvals } from "./approvals";
import { Destination } from "./destination";
import { ConnectionDetails, Failure, button, panel, PrivateView } from "./connection-details";

function ConnectionRow({
  item,
  disconnected,
  showHistory,
}: {
  item: ConnectionSummary;
  disconnected: () => void;
  showHistory: () => void;
}) {
  const { t } = useTranslation();
  const service = useConnectionService();
  // A project role change can shrink a connection without bumping its version.
  // Drop both the old disclosure and its decision token after a list refresh.
  const [pending, setReview] = useState<{ item: ConnectionSummary; result: ConnectionView }>();
  const review = pending?.item === item ? pending.result : undefined;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (review) cancel.current?.focus();
  }, [review]);
  async function change() {
    if (busy) return;
    const same = sessionGuard();
    setBusy(true);
    setFailed(false);
    try {
      if (!review) {
        const checked = await service.review(item.id);
        if (!live.current || !same()) return;
        if (checked.connection.id !== item.id) throw new Error();
        setReview({ item, result: checked });
      } else {
        await service.disconnect(item.id, {
          version: review.connection.version,
          decision_token: review.decision_token,
        });
        if (live.current && same()) disconnected();
      }
    } catch {
      if (live.current && same()) {
        setReview(undefined);
        setFailed(true);
      }
    } finally {
      if (live.current && same()) setBusy(false);
    }
  }
  const connection = review?.connection ?? item;
  return (
    <article className={panel}>
      <h2 className="text-16 font-semibold">
        <bdi>{connection.name}</bdi>
      </h2>
      <p>
        <bdi>{connection.application}</bdi> · <bdi>{connection.client_id}</bdi>
      </p>
      <ConnectionDetails connection={connection} />
      {!review && (
        <button className={button} type="button" value="history" onClick={showHistory}>
          {t("account_settings.history.open")}
        </button>
      )}
      {!review && <Destination connection={connection} />}
      {failed && <Failure>{t("account_settings.connections.change_failed")}</Failure>}
      <button
        className={button}
        ref={trigger}
        type="button"
        hidden={!!review}
        aria-disabled={busy}
        value="review"
        onClick={() => void change()}
      >
        {t("account_settings.connections.review")}
      </button>
      {review && (
        <div className="space-y-3">
          <p>
            {t("account_settings.connections.disconnect_warning")} <bdi>{connection.name}</bdi>
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              ref={cancel}
              aria-disabled={busy}
              className={button}
              type="button"
              value="cancel"
              onClick={() => {
                if (busy) return;
                setReview(undefined);
                requestAnimationFrame(() => trigger.current?.focus());
              }}
            >
              {t("account_settings.connections.cancel")}
            </button>
            <button
              className={button}
              type="button"
              value="disconnect"
              aria-disabled={busy}
              onClick={() => void change()}
            >
              {t("account_settings.connections.disconnect")}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function Connections({ login }: { login: string }) {
  const { t } = useTranslation();
  const { data: user } = useUser();
  const { data, error, mutate } = useConnections();
  const [history, setHistory] = useState<string>();
  const [removed, setRemoved] = useState<string[]>([]);
  const remaining = data?.items.filter((item) => !removed.includes(item.id));
  return (
    <>
      <h1 className="text-20 font-semibold">{t("account_settings.connections.title")}</h1>
      <p>
        <bdi>{user?.email}</bdi>
      </p>
      <p className="text-secondary">{t("account_settings.connections.description")}</p>
      <Approvals login={login} removed={removed} />
      {history === undefined ? (
        <button className={button} type="button" value="all-history" onClick={() => setHistory("")}>
          {t("account_settings.history.all")}
        </button>
      ) : (
        <ConnectionHistory key={history} selected={history} items={remaining ?? []} choose={setHistory} />
      )}
      {removed.length > 0 && <p role="status">{t("account_settings.connections.disconnected")}</p>}
      {error ? (
        <>
          <Failure>{t("account_settings.connections.load_failed")}</Failure>
          <button className={button} type="button" onClick={() => void mutate()}>
            {t("account_settings.connections.retry")}
          </button>
        </>
      ) : !remaining ? (
        <p role="status">{t("account_settings.connections.loading")}</p>
      ) : !remaining.length ? (
        <p className={panel}>{t("account_settings.connections.empty")}</p>
      ) : (
        remaining.map((item) => (
          <ConnectionRow
            key={item.id + ":" + item.version}
            item={item}
            showHistory={() => setHistory(item.id)}
            disconnected={() => {
              setHistory(undefined);
              setRemoved((previous) => [...previous, item.id]);
              void mutate();
            }}
          />
        ))
      )}
      <a className="inline-block underline" href="/">
        {t("account_settings.connections.home")}
      </a>
    </>
  );
}

export function ConnectionsPage() {
  const session = useSession();
  return session.status === "signed-in" && session.loginId ? (
    <PrivateView>
      <Connections key={session.loginId} login={session.loginId} />
    </PrivateView>
  ) : null;
}
