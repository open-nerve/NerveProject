/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useRef, useState } from "react";
import { followInSession } from "@/lib/in-session";

/** What a dialog does with nerve's answer, each told whether the opening that asked is still there. */
type Followers<A, S> = {
  /** What the dialog shows of the answer: the secret, with what is shown beside it. */
  secretOf: (answer: A) => S;
  done?: (answer: A, open: boolean) => void;
  failed: (error: unknown, open: boolean) => void;
};

/**
 * One opening of a dialog that asks nerve for a secret it answers this once (an API token's, a webhook's), as the
 * content of a SecretModal. The secret is this content's state alone, nowhere else on the page nor in the browser's
 * storage, and goes with it. It is shown only in the session it was asked in (followInSession, v0 design 7.7) and in
 * the opening that asked: one answered after that is gone is drawn nowhere. No second request is sent while one is out.
 */
export function useSecretOnce<S>(onClose: () => void) {
  const [secret, setSecret] = useState<S | null>(null);
  const [busy, setBusy] = useState(false);
  const out = useRef(false);
  const open = useRef(true);
  useLayoutEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  /** Settles once nerve's answer has been followed. */
  const ask = async <A>(request: () => Promise<A>, { secretOf, done, failed }: Followers<A, S>): Promise<void> => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    await followInSession(request, {
      done: (answer) => {
        setSecret(secretOf(answer));
        done?.(answer, open.current);
      },
      failed: (error) => failed(error, open.current),
    });
    out.current = false;
    setBusy(false);
  };
  /** Closes the dialog where Escape may: not while the request is out, nor once the secret shows. */
  const leave = () => {
    if (secret === null && !out.current) onClose();
  };
  return { secret, busy, ask, leave };
}
