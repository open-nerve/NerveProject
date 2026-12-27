/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Node } from "@tiptap/pm/model";
import { UnlinkOutline } from "@makeplane/propel/icons";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "@nerve/i18n";
import { cn, isComposing } from "@nerve/utils";
// components
import type { LinkViewProps, LinkViews } from "@/components/links";
// helpers
import { toLinkUrl } from "@/helpers/link-url";

type InputViewProps = {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  focusOnOpen?: boolean;
  error?: string;
};

function InputView({ label, value, placeholder, onChange, focusOnOpen, error }: InputViewProps) {
  const id = useId();
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnOpen) input.current?.focus();
  }, [focusOnOpen]);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="inline-block text-11 font-semibold text-placeholder">
        {label}
      </label>
      <input
        id={id}
        ref={input}
        placeholder={placeholder}
        onClick={(e) => e.stopPropagation()}
        className={cn("w-[280px] rounded-md border border-strong bg-layer-1 p-2 text-13 text-primary outline-none", {
          "border-danger-strong": error,
        })}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <p id={errorId} role="alert" className="text-11 text-danger-primary">
          {error}
        </p>
      )}
    </div>
  );
}

type LinkEditViewProps = {
  viewProps: LinkViewProps;
  switchView: (view: LinkViews) => void;
};

export function LinkEditView({ viewProps }: LinkEditViewProps) {
  const { editor, from, to, url: initialUrl, text: initialText, closeLinkView } = viewProps;
  const { t } = useTranslation();

  // State
  const [positionRef] = useState({ from, to });
  const [localUrl, setLocalUrl] = useState(initialUrl);
  const [localText, setLocalText] = useState(initialText ?? "");
  const [linkRemoved, setLinkRemoved] = useState(false);
  const [urlRefused, setUrlRefused] = useState(false);
  const hasSubmitted = useRef(false);

  const removeLink = useCallback(() => {
    editor.view.dispatch(editor.state.tr.removeMark(from, to, editor.schema.marks.link));
    setLinkRemoved(true);
    closeLinkView();
  }, [editor, from, to, closeLinkView]);

  // Effects
  useEffect(
    () =>
      // Cleanup effect: Remove link if not submitted and url is empty
      () => {
        if (!hasSubmitted.current && !linkRemoved && initialUrl === "") {
          try {
            removeLink();
          } catch (e) {
            console.error("Error removing link", e);
          }
        }
      },
    [removeLink, linkRemoved, initialUrl]
  );

  // Sync state with props
  useEffect(() => {
    setLocalUrl(initialUrl);
  }, [initialUrl]);

  useEffect(() => {
    if (initialText) setLocalText(initialText);
  }, [initialText]);

  // Handlers
  const handleUrlChange = useCallback((value: string) => {
    setLocalUrl(value);
    setUrlRefused(false);
  }, []);

  const applyChanges = useCallback((): boolean => {
    if (linkRemoved) return false;
    const url = toLinkUrl(localUrl);
    if (!url) {
      setUrlRefused(true);
      return false;
    }
    hasSubmitted.current = true;
    if (to >= editor.state.doc.content.size) return false;

    // Apply URL change
    const tr = editor.state.tr;
    tr.removeMark(from, to, editor.schema.marks.link).addMark(from, to, editor.schema.marks.link.create({ href: url }));
    editor.view.dispatch(tr);

    // Apply text change if different. A link of no text could not be seen: it shows its address as it was typed
    const text = localText.trim() === "" ? localUrl.trim() : localText;
    if (text !== initialText) {
      const node = editor.view.state.doc.nodeAt(from) as Node;
      if (!node || !node.marks) return false;

      editor
        .chain()
        .setTextSelection(from)
        .deleteRange({ from: positionRef.from, to: positionRef.to })
        .insertContent({ type: "text", text })
        .setTextSelection({ from, to: from + text.length })
        .run();
      //
      // Restore marks
      node.marks.forEach((mark) => {
        editor.chain().setMark(mark.type.name, mark.attrs).run();
      });
    }

    return true;
  }, [linkRemoved, positionRef, editor, from, to, initialText, localText, localUrl]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !isComposing(e.nativeEvent)) {
        e.preventDefault();
        e.stopPropagation();
        if (applyChanges()) {
          closeLinkView();
          setLocalUrl("");
          setLocalText("");
        }
      }
    },
    [applyChanges, closeLinkView]
  );

  return (
    <fieldset
      onKeyDown={handleKeyDown}
      className="shadow-md animate-in fade-in flex translate-y-1 flex-col gap-3 rounded-sm border-2 border-subtle bg-layer-1 p-2"
      style={{
        transition: "all 0.1s cubic-bezier(.55, .085, .68, .53)",
      }}
    >
      <InputView
        label={t("editor.link.form.url")}
        placeholder={t("editor.link.form.enter_url")}
        value={localUrl}
        onChange={handleUrlChange}
        focusOnOpen
        error={urlRefused ? t("editor.link.invalid") : undefined}
      />
      <InputView
        label={t("editor.link.form.text")}
        placeholder={t("editor.link.form.enter_text")}
        value={localText}
        onChange={setLocalText}
      />
      <div className="bg-strong mb-1 h-[1px] w-full gap-2" />
      <div className="flex items-center gap-2 text-13 text-secondary">
        <UnlinkOutline width={14} height={14} className="inline-block" />
        <button type="button" onClick={removeLink} className="cursor-pointer transition-colors hover:text-placeholder">
          {t("editor.link.form.remove")}
        </button>
      </div>
    </fieldset>
  );
}
