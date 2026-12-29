/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// oxlint-disable-next-line no-restricted-imports -- what wraps it
import { Combobox, Popover } from "@headlessui/react";
import { ChevronDownOutline, InfoOutline, SearchOutline, TickOutline } from "@makeplane/propel/icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePopper } from "react-popper";
// local imports
import { useTranslation } from "@nerve/i18n";
// oxlint-disable-next-line no-restricted-imports -- to retire: another look than the app's tooltip
import { Tooltip } from "@nerve/propel/tooltip";
import { cn, isComposing } from "@nerve/utils";
import { busyButtonProps } from "./busy-button";
import { fieldButtonProps } from "./field-button";
import { StayWithButton } from "./stay-with-button";
import type { ICustomSearchSelectProps } from "./helper";

/**
 * The select's button as the keyboard focuses it (Headless UI's data-focus, which a pointer does not set): a ring
 * inside its edge, whatever outline its caller turns off. Every caller's select shows it, the breadcrumb's and the
 * member dropdown's among them, the latter's when Escape gives it the focus back.
 */
const KEYBOARD_FOCUS =
  "data-focus:outline-1 data-focus:-outline-offset-1 data-focus:outline-solid data-focus:outline-accent-strong";

/**
 * Calls onOpen as it mounts, with the list, and onClose as it unmounts, when the list closes: Headless UI's Popover
 * has no callback for either.
 */
function WhileOpen(props: { onOpen?: () => void; onClose?: () => void }) {
  // the callbacks of the moment the list opened: a caller's new functions on each render do not call them again
  const [{ onOpen, onClose }] = useState(() => props);
  useEffect(() => {
    onOpen?.();
    return () => onClose?.();
  }, [onOpen, onClose]);
  return null;
}

export function CustomSearchSelect<T extends string | number>(props: ICustomSearchSelectProps<T>) {
  const { t } = useTranslation();
  const {
    customButtonClassName = "",
    buttonClassName = "",
    className = "",
    customButton,
    placement,
    busy = false,
    disabled = false,
    footerOption,
    input = false,
    label,
    maxHeight = "md",
    noChevron = false,
    options,
    onOpen,
    onClose,
    optionsClassName = "",
    tabIndex,
    searchPlaceholder = t("search"),
    noResultsMessage = t("common.search.no_matches_found"),
    loadingMessage = t("common.loading_now"),
    defaultOpen = false,
    focusSearchOnOpen = true,
    popperModifiers,
  } = props;
  const [query, setQuery] = useState("");

  const [referenceElement, setReferenceElement] = useState<HTMLButtonElement | null>(null);
  const [popperElement, setPopperElement] = useState<HTMLElement | null>(null);
  // in a form, the button is one of its fields
  const described = fieldButtonProps(props);
  const openedByDefault = useRef(false);
  // The search input is in the list: it takes the focus as the list opens (unless the caller says not), so that
  // typing, the arrows, Enter and Escape reach Headless UI's input (a click on the button leaves the focus on the
  // button). Not scrolled to: popper has not placed the list yet.
  const focusSearch = useCallback((search: HTMLInputElement | null) => {
    search?.focus({ preventScroll: true });
  }, []);

  const { styles, attributes, update } = usePopper(referenceElement, popperElement, {
    placement: placement ?? "bottom-start",
    modifiers: popperModifiers,
  });

  // Headless UI's Popover has no defaultOpen: a list asked to start open opens once, as a click on its button does.
  useEffect(() => {
    if (!defaultOpen || openedByDefault.current || !referenceElement) return;
    openedByDefault.current = true;
    referenceElement.click();
  }, [defaultOpen, referenceElement]);

  const filteredOptions =
    query === "" ? options : options?.filter((option) => option.query.toLowerCase().includes(query.toLowerCase()));

  return (
    // The button is Headless UI's Popover's, which Tab reaches (a Combobox's button is out of the Tab order: Headless
    // UI 2.2 gives it tabIndex -1 whatever its caller says); the search and the options are a Combobox in its panel.
    // The Popover's open state is the only one: its button opens the list (a click, Enter, Space); Escape, a pick of
    // a single value, a click outside and the focus leaving it close it, and Escape and a pick give the button the
    // focus back. Its root does not shrink in a row (shrink-0, which a caller's shrink overrides).
    <Popover className={cn("relative shrink-0 text-left", className)}>
      {({ open, close }) => (
        <>
          {customButton ? (
            <Popover.Button
              ref={setReferenceElement}
              type="button"
              disabled={disabled}
              tabIndex={tabIndex}
              {...described}
              {...busyButtonProps(busy)}
              className={cn(
                "flex w-full items-center justify-between gap-1 text-11",
                KEYBOARD_FOCUS,
                {
                  "cursor-not-allowed text-secondary": disabled,
                  "cursor-progress": busy && !disabled,
                  "cursor-pointer hover:bg-layer-transparent-hover": !busy && !disabled,
                },
                customButtonClassName
              )}
            >
              {customButton}
            </Popover.Button>
          ) : (
            <Popover.Button
              ref={setReferenceElement}
              type="button"
              disabled={disabled}
              tabIndex={tabIndex}
              {...described}
              {...busyButtonProps(busy)}
              className={cn(
                "flex w-full items-center justify-between gap-1 rounded-sm border-[0.5px] border-strong",
                KEYBOARD_FOCUS,
                {
                  "px-3 py-2 text-13": input,
                  "px-2 py-1 text-11": !input,
                  "cursor-not-allowed text-secondary": disabled,
                  "cursor-progress": busy && !disabled,
                  "cursor-pointer hover:bg-layer-transparent-hover": !busy && !disabled,
                },
                buttonClassName
              )}
            >
              {label}
              {!noChevron && !disabled && <ChevronDownOutline className="h-3 w-3 flex-shrink-0" aria-hidden="true" />}
            </Popover.Button>
          )}
          {open && <StayWithButton button={referenceElement} panel={popperElement} update={update} close={close} />}
          {open && (
            <WhileOpen
              onOpen={onOpen}
              onClose={() => {
                // the list opens again with no search
                setQuery("");
                onClose?.();
              }}
            />
          )}
          {createPortal(
            // Popper places the panel, which holds the list and nothing else; the caller's optionsClassName is the
            // panel's, so a caller's width and z-index are those of what popper places.
            <Popover.Panel
              data-prevent-outside-click
              ref={setPopperElement}
              className={cn("z-30", optionsClassName)}
              style={styles.popper}
              {...attributes.popper}
              // Escape closes the list, from the search too: once typing has opened the Combobox, its input takes
              // Escape first and prevents its default, and Headless UI then skips the panel's own handler. No Escape
              // is passed on: a modal around the select stays open, its Escape listening on the document or not.
              // An Escape that ends an input method's composition (Chinese, say) is the input method's: the list
              // stays open too.
              onKeyDownCapture={(event: React.KeyboardEvent) => {
                if (event.key !== "Escape") return;
                event.stopPropagation();
                if (isComposing(event.nativeEvent)) return;
                event.preventDefault();
                close();
              }}
            >
              <SelectionCombobox selection={props} close={close}>
                {/* Static: the list shows while the panel does, whatever the Combobox's own state. Not modal: the
                    panel is the list's, and a modal list makes the rest of the page inert (Headless UI 2.2). */}
                <Combobox.Options
                  as="ul"
                  static
                  modal={false}
                  className="my-1 min-w-48 overflow-y-scroll rounded-md border-[0.5px] border-subtle-1 bg-surface-1 py-2.5 text-11 whitespace-nowrap focus:outline-none"
                >
                  <div className="mx-2 flex items-center gap-1.5 rounded-sm border border-subtle px-2">
                    <SearchOutline className="h-3.5 w-3.5 text-placeholder" />
                    <Combobox.Input
                      ref={focusSearchOnOpen ? focusSearch : undefined}
                      className="w-full bg-transparent py-1 text-11 text-secondary placeholder:text-placeholder focus:outline-none"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={searchPlaceholder}
                    />
                  </div>
                  <div
                    className={cn("vertical-scrollbar mt-2 scrollbar-xs space-y-1 overflow-y-scroll px-2", {
                      "max-h-96": maxHeight === "2xl",
                      "max-h-60": maxHeight === "lg",
                      "max-h-48": maxHeight === "md",
                      "max-h-36": maxHeight === "rg",
                      "max-h-28": maxHeight === "sm",
                    })}
                  >
                    {filteredOptions ? (
                      filteredOptions.length > 0 ? (
                        filteredOptions.map((option) => (
                          <Combobox.Option
                            as="li"
                            key={option.value}
                            value={option.value}
                            className={({ active }) =>
                              cn(
                                "flex w-full cursor-pointer items-center justify-between gap-2 truncate rounded-sm px-1 py-1.5 select-none",
                                {
                                  "bg-layer-transparent-hover": active,
                                  "cursor-not-allowed text-placeholder opacity-60": option.disabled,
                                  "cursor-progress": busy && !option.disabled,
                                }
                              )
                            }
                            disabled={busy || option.disabled}
                          >
                            {({ selected }) => (
                              <>
                                <span className="flex-grow truncate">{option.content}</span>
                                {selected && <TickOutline className="h-3.5 w-3.5 flex-shrink-0" />}
                                {option.tooltip && (
                                  <>
                                    {typeof option.tooltip === "string" ? (
                                      <Tooltip tooltipContent={option.tooltip}>
                                        <InfoOutline className="h-3.5 w-3.5 flex-shrink-0 cursor-pointer text-secondary" />
                                      </Tooltip>
                                    ) : (
                                      option.tooltip
                                    )}
                                  </>
                                )}
                              </>
                            )}
                          </Combobox.Option>
                        ))
                      ) : (
                        <p className="px-1.5 py-1 text-placeholder italic">{noResultsMessage}</p>
                      )
                    ) : (
                      <p className="px-1.5 py-1 text-placeholder italic">{loadingMessage}</p>
                    )}
                  </div>
                  {footerOption}
                </Combobox.Options>
              </SelectionCombobox>
            </Popover.Panel>,
            document.body
          )}
        </>
      )}
    </Popover>
  );
}

/** Keep mode, value and callback correlated at the third-party boundary; null is only a single-mode search reset. */
function SelectionCombobox<T extends string | number>({
  selection,
  close,
  children,
}: {
  selection: ICustomSearchSelectProps<T>;
  close: () => void;
  children: React.ReactNode;
}) {
  // Headless UI keeps the keyboard off a disabled option, but not off one disabled since it came there: Enter would
  // pick that one.
  const isDisabled = (value: T | undefined) =>
    selection.busy || !!selection.options?.some((option) => option.value === value && option.disabled);
  if (selection.multiple) {
    const before = selection.value ?? [];
    return (
      <Combobox<T[], true>
        multiple
        value={before}
        onChange={(after) => {
          const pressed =
            after.find((value) => !before.includes(value)) ?? before.find((value) => !after.includes(value));
          if (!isDisabled(pressed)) selection.onChange(after);
        }}
        disabled={selection.disabled}
      >
        {children}
      </Combobox>
    );
  }
  return (
    <Combobox<T | null>
      value={selection.value}
      disabled={selection.disabled}
      onChange={(picked) => {
        if (picked !== null && !isDisabled(picked)) {
          selection.onChange(picked);
          close();
        }
      }}
    >
      {children}
    </Combobox>
  );
}
