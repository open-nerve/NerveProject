// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { LiteTextEditor } from "./lite-text/editor-implementation";
import { RichTextEditor } from "./rich-text/editor-implementation";

const given = vi.hoisted(() => [] as unknown[]);
vi.mock("@nerve/editor", () => {
  const Editor = (props: { disabledExtensions: unknown }) => {
    given.push(props.disabledExtensions);
    return null;
  };
  return { LiteTextEditorWithRef: Editor, RichTextEditorWithRef: Editor };
});
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("@/components/editor/use-editor-mention", () => ({
  useEditorMention: () => ({ fetchMentions: vi.fn(), mentionScope: "" }),
}));
vi.mock("@/hooks/use-parse-editor-content", () => ({ useParseEditorContent: () => ({ getEditorMetaData: vi.fn() }) }));
vi.mock("./lite-text/toolbar", () => ({ IssueCommentToolbar: () => null }));
vi.mock("@/components/editor/embeds/mentions", () => ({ EditorMentionsRoot: () => null }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const scope = { workspaceSlug: "acme", workspaceId: "w1", id: "e1", label: "Text", initialValue: "<p></p>" };

// what the editor's extensions are built from: another list, though as empty, has them built at each render
it.each([
  ["description", () => <RichTextEditor {...scope} />],
  ["comment", () => <LiteTextEditor {...scope} editable />],
])("hands the %s's editor the same list of extensions at each render", async (_, editor) => {
  given.length = 0;
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(editor()));
  await act(async () => root.render(editor()));
  expect(given.length).toBeGreaterThan(1);
  expect(new Set(given).size).toBe(1);
  await act(async () => root.unmount());
});
