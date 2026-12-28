/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { FloatingOverlay } from "@floating-ui/react";
import type { SuggestionProps } from "@tiptap/suggestion";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
// nerve imports
import { useOutsideClickDetector } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
// helpers
import { DROPDOWN_NAVIGATION_KEYS, getNextValidIndex } from "@/helpers/tippy";
// types
import type { TMentionHandler, TMentionSection, TMentionSuggestion } from "@/types";

export type MentionsListDropdownProps = Pick<
  SuggestionProps<TMentionSection, TMentionSuggestion>,
  "command" | "query"
> &
  Pick<TMentionHandler, "openSearch" | "renderError" | "scope"> & {
    onClose: () => void;
  };

export const MentionsListDropdown = forwardRef(function MentionsListDropdown(props: MentionsListDropdownProps, ref) {
  const { command, query, openSearch, renderError, scope, onClose } = props;
  const { t } = useTranslation();
  const currentScope = useRef<() => boolean>(() => true);
  const ended = useRef(false);
  useLayoutEffect(() => {
    currentScope.current = scope?.capture() ?? (() => true);
    const end = () => {
      ended.current = true;
      setSections([]);
      setFailure(undefined);
      setIsLoading(false);
      queueMicrotask(onClose);
    };
    if (!currentScope.current()) end();
    return scope?.subscribe(end);
  }, [scope, onClose]);
  // states
  const [search] = useState(() => openSearch?.());
  const [sections, setSections] = useState<TMentionSection[]>([]);
  const [selectedIndex, setSelectedIndex] = useState({
    section: 0,
    item: 0,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const [retry, setRetry] = useState(0);
  // refs
  const dropdownContainer = useRef<HTMLDivElement>(null);

  const selectItem = useCallback(
    (sectionIndex: number, itemIndex: number) => {
      if (ended.current || !currentScope.current() || isLoading || failure) return;
      try {
        const item = sections?.[sectionIndex]?.items?.[itemIndex];
        const transactionId = uuidv4();
        if (item) {
          command({
            ...item,
            id: transactionId,
          });
        }
      } catch (error) {
        console.error("Error selecting mention item:", error);
      }
    },
    [command, sections, isLoading, failure]
  );

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }: { event: KeyboardEvent }) => {
      if (!DROPDOWN_NAVIGATION_KEYS.includes(event.key)) return false;
      // Until the answer is there, a name may still come that Enter is meant for.
      if (!isLoading && !sections.length) return false;

      if (event.key === "Enter") {
        selectItem(selectedIndex.section, selectedIndex.item);
        return true;
      }

      const newIndex = getNextValidIndex({
        event,
        sections,
        selectedIndex,
      });
      if (newIndex) {
        setSelectedIndex(newIndex);
      }

      return true;
    },
  }));

  // initialize the select index to 0 by default
  useEffect(() => {
    setSelectedIndex({
      section: 0,
      item: 0,
    });
  }, [sections]);

  // Who is found by a longer query is found by the start of it: after this one there is nobody to look for.
  const nobody = useRef<string | null>(null);

  // End the previous request as soon as the query changes, including the next debounce window.
  useLayoutEffect(() => {
    if (nobody.current !== null && query.startsWith(nobody.current)) return;
    nobody.current = null;
    let current = true;
    setSections([]);
    setFailure(undefined);
    setIsLoading(!!search);
    const timer = setTimeout(() => {
      if (!search || ended.current || !currentScope.current()) return;
      void search(query)
        .then((answer) => {
          if (!current || ended.current || !currentScope.current()) return undefined;
          setSections(answer);
          if (!answer.length) nobody.current = query;
          return undefined;
        })
        .catch((error: unknown) => {
          if (current && !ended.current && currentScope.current()) setFailure({ error });
        })
        .finally(() => {
          if (current) setIsLoading(false);
        });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, search, retry]);

  // scroll to the dropdown item when navigating via keyboard
  useLayoutEffect(() => {
    const container = dropdownContainer?.current;
    if (!container) return;

    const item = container.querySelector(`#mention-item-${selectedIndex.section}-${selectedIndex.item}`) as HTMLElement;
    if (item) {
      const containerRect = container.getBoundingClientRect();
      const itemRect = item.getBoundingClientRect();

      const isItemInView = itemRect.top >= containerRect.top && itemRect.bottom <= containerRect.bottom;

      if (!isItemInView) {
        item.scrollIntoView({ block: "nearest" });
      }
    }
  }, [selectedIndex]);

  useOutsideClickDetector(dropdownContainer, onClose);

  return (
    <>
      {/* Backdrop */}
      <FloatingOverlay
        style={{
          zIndex: 99,
        }}
        lockScroll
      />
      <div
        role="presentation"
        ref={dropdownContainer}
        className="relative max-h-80 w-[14rem] space-y-2 overflow-y-auto rounded-md border-[0.5px] border-strong bg-surface-1 px-2 py-2.5 shadow-raised-200"
        style={{
          zIndex: 100,
        }}
        onClick={(e) => {
          e.stopPropagation();
        }}
        // the focus stays in the editor, whose keys choose from the list
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {isLoading ? (
          <div className="text-center text-13 text-placeholder">{t("editor.suggestions.loading")}</div>
        ) : failure ? (
          (renderError?.(failure.error, () => setRetry((value) => value + 1)) ?? (
            <div role="alert">{t("editor.suggestions.failed")}</div>
          ))
        ) : sections.length ? (
          sections.map((section, sectionIndex) => (
            <div key={section.key} className="space-y-2">
              {section.i18n_title && <h6 className="text-11 font-semibold text-tertiary">{t(section.i18n_title)}</h6>}
              {section.items.map((item, itemIndex) => {
                const isSelected = sectionIndex === selectedIndex.section && itemIndex === selectedIndex.item;

                return (
                  <button
                    key={item.id}
                    id={`mention-item-${sectionIndex}-${itemIndex}`}
                    type="button"
                    className={cn(
                      "flex w-full items-center gap-2 truncate rounded-sm px-1 py-1.5 text-left text-11 text-secondary hover:bg-layer-1-hover",
                      {
                        "bg-layer-1-hover": isSelected,
                      }
                    )}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      selectItem(sectionIndex, itemIndex);
                    }}
                    onMouseEnter={() =>
                      setSelectedIndex({
                        section: sectionIndex,
                        item: itemIndex,
                      })
                    }
                  >
                    <span className="grid size-5 flex-shrink-0 place-items-center">{item.icon}</span>
                    {item.subTitle && (
                      <h5 className="flex-shrink-0 text-11 whitespace-nowrap text-tertiary">{item.subTitle}</h5>
                    )}
                    <p className="flex-grow truncate">{item.title}</p>
                  </button>
                );
              })}
            </div>
          ))
        ) : (
          <div className="text-center text-13 text-placeholder">{t("editor.suggestions.none")}</div>
        )}
      </div>
    </>
  );
});

MentionsListDropdown.displayName = "MentionsListDropdown";
