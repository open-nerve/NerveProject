/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
/**
 * The one stand-in for the editors of this folder, lite-text and rich-text, for tests that are not about what an editor
 * makes of a document: a text field that shows the stored HTML itself.
 *
 *   vi.mock("@/components/editor/rich-text", () => import("@/components/editor/fake-editor"));
 *
 * It keeps to the real ones in what a host can tell, and fake-editor.test.tsx runs one table over both:
 * - An editor is built in an effect after the first commit, from the initialValue of the last render, and built again,
 *   as another field, when `editable` or the signal of `images` changes. Any other render's initialValue shows nothing.
 * - The ref is null until the editor is built. A moment later, unless it has been built again by then, it takes the
 *   focus if autofocus asks for it, and handleEditorReady is told.
 * - onChange, onEnterKeyPress and handleEditorReady are the last render's.
 * - onChange is for what the user enters, takes back and puts back again. setEditorValue and clearEditor call it only
 *   when asked to, leave the focus alone and end what can be taken back.
 * - isEditorReadyToDiscard is false while an image of the content has no file.
 * - Enter in lite calls onEnterKeyPress, without an argument, unless it is pressed with another key or ends a
 *   composition; in rich it is a new line, and nothing is called.
 * - A read-only field takes no input.
 *
 * What it does not do:
 * - Read the HTML: any text is content, and is kept to the letter. No schema, caret, menus, commands or uploads, nor
 *   lite's toolbar with its submit button. The other methods of the ref are missing, so that using one fails.
 * - Give the blocks their ids by itself, as the real editor does a moment after it is built from a body without them:
 *   that would add a change to every test. A test that is about it calls giveBlockIds.
 * - Take back at once what was typed in one go: it takes back one change at a time.
 * - Load lazily (lazy-editors.test.tsx).
 */
import { act, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import type { EditorRefApi } from "@nerve/editor";
import { convertHTMLToMarkdown, isComposing } from "@nerve/utils";
import { contentImageIDs } from "@/hooks/editor/verify-images";
import type { LiteTextEditor as RealLiteTextEditor } from "./lite-text/editor";
import type { RichTextEditor as RealRichTextEditor } from "./rich-text/editor";

type LiteProps = ComponentProps<typeof RealLiteTextEditor>;
type RichProps = ComponentProps<typeof RealRichTextEditor>;
type Props = LiteProps | (RichProps & { onEnterKeyPress?: undefined });
type Content = { html: string; past: string[]; future: string[] };
type Api = Pick<
  EditorRefApi,
  | "clearEditor"
  | "focus"
  | "getMarkDown"
  | "isAnyDropbarOpen"
  | "isEditorReadyToDiscard"
  | "redo"
  | "setEditorValue"
  | "undo"
>;

const migrations = new WeakMap<Element, () => void>();
/** The ids that the real editor gives, as it is built, to the blocks of the content that lack one. */
export const giveBlockIds = (field: Element) => act(async () => migrations.get(field)!());

/** "block-1" and on, in the order of the document. */
const withBlockIds = (html: string) => {
  let count = html.match(/\sdata-id=/g)?.length ?? 0;
  return html.replace(
    /<(p|h[1-6]|ul|ol|li|blockquote|pre)(?=[\s>])(?![^>]*\sdata-id=)/g,
    (tag) => `${tag} data-id="block-${++count}"`
  );
};

function Field({ kind, ...props }: Props & { kind: "lite" | "rich" }) {
  const { ref, id, editable = true, images, editorProps, autofocus } = props;
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const field = useRef<HTMLTextAreaElement>(null);
  const content = useRef<Content>({ html: "", past: [], future: [] });
  const [, redraw] = useState(0);
  const [built, setBuilt] = useState(0);

  const show = (next: Content, options?: { isMigrationUpdate: boolean }) => {
    content.current = next;
    redraw((count) => count + 1);
    if (options) latest.current.onChange?.({}, next.html, options);
  };
  const enter = (html: string) => {
    const { html: before, past } = content.current;
    if (latest.current.editable !== false && html !== before)
      show({ html, past: [...past, before], future: [] }, { isMigrationUpdate: false });
  };
  const undo = () => {
    const { html, past, future } = content.current;
    if (past.length)
      show({ html: past.at(-1)!, past: past.slice(0, -1), future: [html, ...future] }, { isMigrationUpdate: false });
  };
  const redo = () => {
    const { html, past, future } = content.current;
    if (future.length)
      show({ html: future[0]!, past: [...past, html], future: future.slice(1) }, { isMigrationUpdate: false });
  };
  const replace = (html: string, emitUpdate = false) =>
    show({ html, past: [], future: [] }, emitUpdate ? { isMigrationUpdate: false } : undefined);
  const migrate = () => {
    const { html, ...history } = content.current;
    const next = withBlockIds(html);
    if (latest.current.editable !== false && next !== html)
      show({ html: next, ...history }, { isMigrationUpdate: true });
  };

  useEffect(() => {
    content.current = { html: latest.current.initialValue, past: [], future: [] };
    setBuilt((count) => count + 1);
  }, [editable, images?.signal]);
  useImperativeHandle<Partial<EditorRefApi> | null, Api | null>(
    ref as React.Ref<Partial<EditorRefApi> | null>,
    () =>
      built === 0
        ? null
        : {
            clearEditor: (emitUpdate) => replace("<p></p>", emitUpdate),
            focus: () => field.current?.focus(),
            getMarkDown: () =>
              convertHTMLToMarkdown({
                description_html: content.current.html,
                metaData: { file_assets: [], user_mentions: [] },
              }),
            isAnyDropbarOpen: () => false,
            isEditorReadyToDiscard: () => !contentImageIDs(content.current.html).incomplete,
            redo,
            setEditorValue: replace,
            undo,
          },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the methods read what is current
    [built]
  );
  useEffect(() => {
    if (built === 0) return;
    migrations.set(field.current!, migrate);
    const ready = setTimeout(() => {
      if (autofocus) field.current?.focus();
      latest.current.handleEditorReady?.(true);
    }, 0);
    return () => {
      clearTimeout(ready);
      latest.current.handleEditorReady?.(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each editor built
  }, [built]);

  if (built === 0) return null;
  return (
    <textarea
      key={built}
      ref={field}
      aria-label={kind === "rich" ? "description" : undefined}
      {...(editorProps?.attributes as Record<string, string> | undefined)}
      id={id}
      readOnly={!editable}
      value={content.current.html}
      onChange={(event) => enter(event.target.value)}
      onKeyDown={(event) => {
        const { key, shiftKey, ctrlKey, metaKey, altKey } = event;
        if (isComposing(event.nativeEvent) || latest.current.editable === false) return;
        const mod = ctrlKey || metaKey;
        if (kind === "lite" && key === "Enter" && !shiftKey && !mod && !altKey) {
          event.preventDefault();
          latest.current.onEnterKeyPress?.();
        } else if (key === "z" && mod && !altKey) {
          event.preventDefault();
          (shiftKey ? redo : undo)();
        }
      }}
    />
  );
}

export const LiteTextEditor = (props: LiteProps) => <Field kind="lite" {...props} />;
export const RichTextEditor = (props: RichProps) => <Field kind="rich" {...props} />;
