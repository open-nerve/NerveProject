/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { useIssueDetail } from "./store/use-issue-detail";

/** The work item that an address names by its number ("WEB-1"), once it is read; none of another address. */
export function useNumberedWorkItem(identifier: string | undefined): Issue | undefined {
  const { getIssueById, getIssueIdByIdentifier } = useIssueDetail().issue;
  const id = identifier ? getIssueIdByIdentifier(identifier) : undefined;
  return id ? getIssueById(id) : undefined;
}
