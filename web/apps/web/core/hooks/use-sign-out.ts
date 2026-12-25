/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// components
import { useLeaveSession } from "@/components/common/leave-guard";
// hooks
import { useUser } from "@/hooks/store/user";
// lib
import { sessionGuard } from "@/lib/in-session";

/**
 * Signs the caller out (the user store's signOut, M2 design 7.1): resolves true once signed out. In a workspace it
 * first waits for the saves on their way, and asks about what is not saved (useLeaveSession): resolves false when they
 * stay, have gone to another page meanwhile, or another tab has changed the session by then. When nerve's logout fails the
 * session stays, and a toast says so: resolves false then. Never rejects. The one place a page signs out.
 */
export function useSignOut(): () => Promise<boolean> {
  const { signOut } = useUser();
  const { t } = useTranslation();
  const leaves = useLeaveSession();
  return async () => {
    const inSession = sessionGuard();
    if (!(await leaves()) || !inSession()) return false;
    return signOut().then(
      () => true,
      () => {
        setToast({
          type: TOAST_TYPE.ERROR,
          title: t("auth.sign_out.toast.error.title"),
          message: t("auth.sign_out.toast.error.message"),
        });
        return false;
      }
    );
  };
}
