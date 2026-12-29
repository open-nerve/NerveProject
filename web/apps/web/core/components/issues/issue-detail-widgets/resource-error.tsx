/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { DirectoryReadError } from "@/components/common/directory-read-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { followInSession } from "@/lib/in-session";
import { usePermissionScope } from "@/hooks/use-permission-scope";

export function DetailResourceError({
  error,
  retry,
  workspaceSlug,
  projectId,
  issueId,
}: {
  error: unknown;
  retry: () => Promise<unknown>;
  workspaceSlug: string;
  projectId: string | undefined;
  issueId: string;
}) {
  const scope = usePermissionScope(workspaceSlug, projectId, issueId);
  if (!error || error instanceof SessionChangedError) return null;
  const reread = async () => {
    const current = scope();
    if (!current()) return;
    // The resource owns the current failure and keeps it visible if this read is refused again.
    await followInSession(retry, { failed: () => undefined });
  };
  return <DirectoryReadError error={error} retry={reread} />;
}
