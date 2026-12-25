/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useRef } from "react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, dismissToast, retitleToast, setToast } from "@nerve/propel/toast";
// components
import { useLeaveSession } from "@/components/common/leave-guard";
// hooks
import { useUser } from "@/hooks/store/user";
// lib
import { sessionGuard } from "@/lib/in-session";

/** How long a sign-out waits, for the saves or for nerve's logout, before it says so: most take less. */
const SILENT_MS = 500;

/** The one toast that says what a sign-out waits for: nothing else on the page tells it. */
function waitingToast() {
  let id: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    say(title: string) {
      clearTimeout(timer);
      if (id) retitleToast(id, title);
      else timer = setTimeout(() => (id = setToast({ type: TOAST_TYPE.LOADING, title })), SILENT_MS);
    },
    end() {
      clearTimeout(timer);
      if (id) dismissToast(id);
      id = undefined;
    },
  };
}

/**
 * Signs the caller out (the user store's signOut, M2 design 7.1): resolves true once signed out. In a workspace it
 * first waits for the saves on their way, and asks about what is not saved (useLeaveSession): resolves false when they
 * stay, have gone to another page meanwhile, or another tab has changed the session by then. The logout that follows is
 * not taken back, wherever they go: the toast stays until it is over, and asked again meanwhile this resolves false.
 * When nerve's logout fails the session stays, and a toast says so: resolves false then. Never rejects. The one place a
 * page signs out.
 */
export function useSignOut(): () => Promise<boolean> {
  const { signOut } = useUser();
  const { t } = useTranslation();
  const leaves = useLeaveSession();
  const loggingOut = useRef(false);
  return async () => {
    if (loggingOut.current) return false;
    const inSession = sessionGuard();
    const toast = waitingToast();
    try {
      toast.say(t("auth.sign_out.toast.saving"));
      if (!(await leaves(toast.end)) || !inSession()) return false;
      toast.say(t("auth.sign_out.toast.signing_out"));
      loggingOut.current = true;
      await signOut().finally(() => (loggingOut.current = false));
      return true;
    } catch {
      setToast({
        type: TOAST_TYPE.ERROR,
        title: t("auth.sign_out.toast.error.title"),
        message: t("auth.sign_out.toast.error.message"),
      });
      return false;
    } finally {
      toast.end();
    }
  };
}
