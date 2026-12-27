// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A version goes on taking its author's next saves for a while: its content changes, its id does not. The dialog and
// the editor in it are real, and so is what SWR keeps of the version's last read.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SWRConfig, type Cache } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { editorDOM } from "@/components/editor/fake-editor-dom";
import { DescriptionVersionsRoot } from "./root";
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({}));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/use-editor-mention", () => ({
  useEditorMention: () => ({ fetchMentions: async () => ({ sections: [] }), mentionScope: "scope" }),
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

let root: Root;
let host: HTMLElement;
let reads: ((html: string) => void)[];
const restored = vi.fn<(html: string) => Promise<void>>(async () => {});
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  editorDOM();
  reads = [];
  restored.mockClear();
  const cache: Cache<string> = new Map();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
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
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(500)));
const click = async (name: string) => {
  const button = [...document.querySelectorAll("button")].find((item) => item.textContent === name)!;
  await act(async () => button.click());
  await settle();
};
const answer = async (html: string) => {
  await act(async () => reads.shift()!(html));
  await settle();
};
const shown = () => document.querySelector(".tiptap")?.textContent;

it("a version opened again shows what has been saved into it since, and that is what Restore sends", async () => {
  await click("open the version");
  await answer("<p>First</p>");
  expect(shown()).toBe("First");
  await click("common.cancel");
  expect(shown()).toBeUndefined();
  await click("open the version");
  await answer("<p>First, and more</p>");
  expect(shown()).toBe("First, and more");
  await click("common.actions.restore");
  expect(restored.mock.calls).toEqual([["<p>First, and more</p>"]]);
});
