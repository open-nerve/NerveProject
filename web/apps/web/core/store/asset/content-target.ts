/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Asset, AssetCreate } from "@nerve/api-client";
import type { ContentHost, ContentUse } from "./content-view";
/** What a file of each is to nerve: an attachment's purpose, then an image's of the text. */
const PURPOSES = {
  issue: ["ISSUE_ATTACHMENT", "ISSUE_DESCRIPTION"],
  comment: ["COMMENT_ATTACHMENT", "COMMENT_DESCRIPTION"],
  new_comment: ["COMMENT_ATTACHMENT", "COMMENT_DESCRIPTION"],
  draft: ["DRAFT_ISSUE_ATTACHMENT", "DRAFT_ISSUE_DESCRIPTION"],
} as const satisfies Record<ContentHost["kind"], readonly AssetCreate["purpose"][]>;
/** The id nerve knows the host by: a comment not written yet is its work item's. */
function idOf(host: ContentHost): string {
  switch (host.kind) {
    case "issue":
    case "new_comment":
      return host.issueID;
    case "comment":
      return host.commentID;
    case "draft":
      return host.draftID;
    default:
      return host satisfies never;
  }
}
export function contentTarget(host: ContentHost, use: ContentUse): Pick<AssetCreate, "purpose" | "scope"> {
  const [attachment, description] = PURPOSES[host.kind];
  return { purpose: use === "attachment" ? attachment : description, scope: { kind: host.kind, id: idOf(host) } };
}
export function matchesContent(asset: Asset, host: ContentHost, use?: ContentUse): boolean {
  return (use ? [use] : (["attachment", "description"] as const)).some((value) => {
    const target = contentTarget(host, value);
    return (
      asset.purpose === target.purpose && asset.scope.kind === target.scope.kind && asset.scope.id === target.scope.id
    );
  });
}
