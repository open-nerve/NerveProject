/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Profile } from "@nerve/api-client";
// helpers
import { EPageTypes } from "@/helpers/authentication.helper";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUserProfile } from "@/hooks/store/user";
import { useWorkspacesFetch } from "@/hooks/use-workspaces-fetch";
// lib
import { followedNextPath, landingPath } from "@/lib/landing";

/** Whether the account is done with onboarding (M2 design 7.4): its profile says so, or every step is done. */
export const isOnboarded = (profile: Profile) =>
  profile.is_onboarded ||
  (profile.onboarding_step.profile_complete &&
    profile.onboarding_step.workspace_create &&
    profile.onboarding_step.workspace_invite &&
    profile.onboarding_step.workspace_join);

/**
 * What AuthenticationWrapper does about the landing: nothing, where the page does not land the account; wait for the
 * caller's workspaces; say nerve cannot be reached, with a retry; or go to the landing.
 */
export type Landing =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "unavailable"; retry: () => void }
  | { kind: "go"; to: string };

/**
 * The landing of a signed-in account (M3 design 3.14), the whole decision: an onboarded account that the sign-in or
 * sign-up page, or the onboarding page, sends on without a valid next_path goes where its workspaces decide, the one
 * it opened last first (landingPath). A next_path that is a workspace's page (workspaceSlugOf, by the app's routes) is
 * followed only once the account's workspaces have it (followedNextPath; M8 P5 spec §2.13, the owner's (c) of
 * 2026-12-10): else the account lands as without one, at the landing once onboarded, at /onboarding before. Any other
 * next_path is the wrapper's to follow (M2 design 3.18). The caller's workspaces are fetched, for the session, only when
 * one of these decides: the signed-in account's own, its session's store and fetch, never an account's before it. When
 * nerve cannot give them again, those held decide, but for a next_path into none of them: the next answer may have it.
 */
export function useLanding(
  pageType: EPageTypes,
  validNextPath: string | undefined,
  workspaceSlugOf: (path: string) => string | undefined
): Landing {
  const { data: profile } = useUserProfile();
  const { workspaces } = useWorkspace();
  const onboarded = profile !== undefined && isOnboarded(profile);
  // the pages that send a signed-in account on: the sign-in and sign-up pages, the onboarding page once it is done
  const sends =
    profile !== undefined &&
    (pageType === EPageTypes.NON_AUTHENTICATED || (pageType === EPageTypes.ONBOARDING && onboarded));
  const decides = sends && (validNextPath ? workspaceSlugOf(validNextPath) !== undefined : onboarded);
  const listed = useWorkspacesFetch(decides);
  if (!decides) return { kind: "none" };
  if (validNextPath && workspaces && followedNextPath(validNextPath, workspaceSlugOf, workspaces))
    return { kind: "none" };
  if (listed.error && (validNextPath || !workspaces)) return { kind: "unavailable", retry: () => void listed.mutate() };
  if (!workspaces) return { kind: "loading" };
  return { kind: "go", to: onboarded ? landingPath(workspaces, profile.last_workspace_id) : "/onboarding" };
}
