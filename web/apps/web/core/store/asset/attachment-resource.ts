/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Asset, Attachment } from "@nerve/api-client";
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { AttachmentService, AttachmentTarget } from "@/services/attachment.service";
import type { AssetService } from "@/services/asset.service";
import type { IssueRootStore } from "@/store/issue/root.store";
import type { ContentView } from "./content-view";
import { PagedContent } from "./paged-content";
import { ContentDeletion } from "./content-deletion";
import { matchesContent } from "./content-target";
export class AttachmentResource extends PagedContent<Attachment> {
  private readonly deletion: ContentDeletion;
  constructor(
    root: IssueRootStore,
    view: ContentView,
    list: AttachmentService,
    assets: AssetService,
    private readonly afterChange?: () => Promise<void>
  ) {
    const host = view.host;
    if (host.kind === "new_comment") throw new Error("A new comment has preparations, not an attachment list");
    const target: AttachmentTarget = {
      kind: host.kind,
      id: host.kind === "draft" ? host.draftID : host.kind === "comment" ? host.commentID : host.issueID,
    };
    super(root, view, (cursor, signal) => list.list(target, cursor, signal));
    this.deletion = new ContentDeletion(this, assets, () => this.refresh());
  }
  get uncertainIDs(): readonly string[] {
    return this.deletion.uncertainIDs;
  }
  remove(id: string, onConfirmed?: () => void): Promise<void> {
    return this.root.unanswered.count((answered) =>
      this.deletion.remove(id, () => {
        answered();
        onConfirmed?.();
      })
    );
  }
  /** The read behind the refresh control also settles uncertain deletions. */
  async retryRead(): Promise<void> {
    await this.deletion.verify();
  }
  /** The uncertain IDs still visible after a fresh read; only those may be deleted again explicitly. */
  verifyDeletion(): Promise<ReadonlySet<string>> {
    return this.deletion.verify();
  }
  /** onConfirmed hears that the file is this host's, before the read after that. */
  async afterUpload(asset: Asset, onConfirmed?: () => void): Promise<void> {
    this.assertCurrent();
    if (asset.state !== "uploaded" || !asset.is_bound || !matchesContent(asset, this.view.host, "attachment"))
      throw new SessionChangedError();
    onConfirmed?.();
    if (this.current) await this.refreshConfirmed(() => this.refresh());
  }
  /** The list, and what the host of its files says of them, as nerve has both after a command. */
  private async refresh(): Promise<void> {
    await Promise.all([this.load(), this.afterChange?.()]);
  }
  override dispose(): void {
    this.deletion?.dispose();
    super.dispose();
  }
}
