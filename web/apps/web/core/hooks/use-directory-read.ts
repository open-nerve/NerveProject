/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Workspace } from "@nerve/api-client";
import { useMemo, useState } from "react";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { useIssueDetail } from "./store/use-issue-detail";
import { usePermissionIdentity } from "./use-permission-identity";
import { usePermissionScope } from "./use-permission-scope";

/** Only the dropdown's pending/error state. Directory values and permission facts remain in their stores. */
export function useDirectoryRead(
  workspaceSlug: string | undefined,
  projectId: string | undefined,
  read?: (workspace: Pick<Workspace, "id" | "slug">) => Promise<unknown>
) {
  const { rootIssueStore: root } = useIssueDetail();
  const workspace = workspaceSlug ? root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug) : undefined;
  const identity = usePermissionIdentity(workspaceSlug, projectId);
  const scope = usePermissionScope(workspaceSlug ?? "", projectId, "directory");
  const owner = useMemo(() => ({ request: 0, scope, identity }), [scope, identity]);
  const [state, setState] = useState<{ owner: typeof owner; loading: boolean; error?: unknown }>();
  const load = async () => {
    const current = owner.scope();
    if (!read || !workspace || !current()) return;
    const request = ++owner.request;
    const active = () => current() && request === owner.request;
    setState({ owner, loading: true });
    try {
      const answer = await read(workspace);
      if (!active()) return;
      if (answer === undefined) throw new Error("Directory read was superseded");
      setState({ owner, loading: false });
    } catch (error) {
      if (active())
        setState({ owner, loading: false, error: error instanceof SessionChangedError ? undefined : error });
    }
  };
  return {
    load,
    loading: state?.owner === owner && state.loading,
    error: state?.owner === owner ? state.error : undefined,
  };
}
