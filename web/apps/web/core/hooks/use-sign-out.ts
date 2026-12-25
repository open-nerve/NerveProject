/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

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
 * Signs the caller out (the user store's signOut, M2 design 7.1): resolves true once signed out. It first waits for the
 * saves on their way, and asks about what is not saved (useLeaveSession): resolves false when they stay, have gone to
 * another page meanwhile, or another tab has changed the session by then. A change that nerve refuses as this waits
 * does not keep them in: it was not saved whether they stay or not, and on a computer that others use they must get
 * out. The toast that names its work item (useRefusedChange) is still there on the sign-in page.
 * The logout that follows is not taken back, wherever they go: the toast stays until it is over, and asked again
 * meanwhile, by whatever else of the page signs out, this resolves false. When nerve's logout fails the session stays,
 * and a toast says so: resolves false then. Never rejects. The one place a page signs out.
 */
export function useSignOut(): () => Promise<boolean> {
  const user = useUser();
  const { t } = useTranslation();
  const leaves = useLeaveSession();
  return async () => {
    if (user.signingOut) return false;
    const inSession = sessionGuard();
    const toast = waitingToast();
    const ready = async () => {
      toast.say(t("auth.sign_out.toast.saving"));
      if (!(await leaves(toast.end)) || !inSession()) return false;
      toast.say(t("auth.sign_out.toast.signing_out"));
      return true;
    };
    try {
      return await user.signOut(ready);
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
