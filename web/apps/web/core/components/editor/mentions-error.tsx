/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { DirectoryReadError } from "@/components/common/directory-read-error";
import { SessionChangedError } from "@/lib/auth/token-manager";

export function EditorMentionsError({ error, retry }: { error: unknown; retry: () => void }) {
  if (error instanceof SessionChangedError) return null;
  return <DirectoryReadError error={error} retry={retry} />;
}
