// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A version goes on taking its author's next saves for a while: its content changes, its id does not. The dialog and
// the editor in it are real, and so is what SWR keeps of the version's last read.
import { act } from "react";
import { SWRConfig, type Cache } from "swr";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, press, settle } from "@/lib/fake-dom";
import { editorDOM } from "@/components/editor/fake-editor-dom";
import { DescriptionVersionsRoot } from "./root";
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/use-editor-mention", () => ({
  useEditorMention: () => ({ openMentions: () => async () => [], mentionScope: "scope" }),
}));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("@/hooks/store/use-workspace", () => ({ useWorkspace: () => ({ getWorkspaceBySlug: () => ({ id: "ws" }) }) }));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
vi.mock("./dropdown", () => ({
  DescriptionVersionsDropdown: ({ onVersionClick }: { onVersionClick: (id: string) => void }) => (
    <button type="button" onClick={() => onVersionClick("v")}>
      open the version
    </button>
  ),
}));

let reads: ((html: string) => void)[];
const restored = vi.fn<(html: string) => Promise<void>>(async () => {});
beforeEach(async () => {
  vi.useFakeTimers();
  editorDOM();
  reads = [];
  restored.mockClear();
  const cache: Cache<string> = new Map();
  await draw(
    <SWRConfig value={{ provider: () => cache }}>
      <DescriptionVersionsRoot
        workspaceSlug="ws"
        projectId="A"
        scopeKey="one"
        versions={[{ id: "v", ownerId: "actor", lastSavedAt: "2026-10-30T00:00:00Z" }]}
        entityInformation={{
          id: "x",
          createdAt: new Date(),
          createdByDisplayName: "actor",
          isRestoreDisabled: false,
        }}
        retryList={async () => {}}
        readDescription={() => new Promise<string>((resolve) => reads.push(resolve))}
        handleRestore={restored}
      />
    </SWRConfig>
  );
});
const answer = async (html: string) => {
  await act(async () => reads.shift()!(html));
  await settle(500);
};
const shown = () => document.querySelector(".tiptap")?.textContent;

it("a version opened again shows what has been saved into it since, and that is what Restore sends", async () => {
  await press("open the version");
  await settle(500);
  await answer("<p>First</p>");
  expect(shown()).toBe("First");
  await press("common.cancel");
  await settle(500);
  expect(shown()).toBeUndefined();
  await press("open the version");
  await settle(500);
  await answer("<p>First, and more</p>");
  expect(shown()).toBe("First, and more");
  await press("common.actions.restore");
  await settle(500);
  expect(restored.mock.calls).toEqual([["<p>First, and more</p>"]]);
});
