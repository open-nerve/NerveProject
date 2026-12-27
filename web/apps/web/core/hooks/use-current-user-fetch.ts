/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useUser } from "@/hooks/store/user";
import { useSessionSWR } from "@/lib/use-session-swr";
import type { OwnReads } from "@/lib/use-session-swr";
/** Account pages and their images share the session's existing account request. */
export function useCurrentUserFetch(wanted = true, config?: OwnReads) {
  const { fetchCurrentUser } = useUser();
  return useSessionSWR(wanted ? ["CURRENT_USER"] : null, () => fetchCurrentUser(), {
    revalidateOnReconnect: false,
    ...config,
  });
}
