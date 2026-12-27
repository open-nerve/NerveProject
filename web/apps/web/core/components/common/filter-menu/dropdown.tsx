/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { Fragment, cloneElement, useState } from "react";
import { detectOverflow, type Boundary, type Modifier, type Placement } from "@popperjs/core";
import { usePopper } from "react-popper";
// headless ui
// oxlint-disable-next-line no-restricted-imports -- the panel keeps within the page by modifiers of its own
import { Popover, Transition } from "@headlessui/react";
// ui
import { Button } from "@nerve/propel/button";
import { useTranslation } from "@nerve/i18n";

type Props = {
  children: React.ReactNode;
  icon?: React.ReactElement<{ className?: string; strokeWidth?: number | string }>;
  miniIcon?: React.ReactNode;
  title?: string;
  placement?: Placement;
  disabled?: boolean;
  tabIndex?: number;
  menuButton?: React.ReactNode;
  isFiltersApplied?: boolean;
};

// Popper listens for scrolling and window resizing. Content loading above this button can move it without either
// event. Follow its geometry only for this panel's Popper lifetime, including its leave transition.
const followReference: Modifier<"followReference", Record<string, unknown>> = {
  name: "followReference",
  enabled: true,
  phase: "write",
  fn: () => undefined,
  effect: ({ state, instance }) => {
    const view = state.elements.popper.ownerDocument.defaultView;
    if (!view) return;
    let previous = state.elements.reference.getBoundingClientRect();
    let previousPanel = state.elements.popper.getBoundingClientRect();
    let frame: number;
    const follow = () => {
      const current = state.elements.reference.getBoundingClientRect();
      const currentPanel = state.elements.popper.getBoundingClientRect();
      if (
        current.x !== previous.x ||
        current.y !== previous.y ||
        current.width !== previous.width ||
        current.height !== previous.height ||
        currentPanel.width !== previousPanel.width ||
        currentPanel.height !== previousPanel.height
      ) {
        previous = current;
        previousPanel = currentPanel;
        void instance.update();
      }
      frame = view.requestAnimationFrame(follow);
    };
    frame = view.requestAnimationFrame(follow);
    return () => view.cancelAnimationFrame(frame);
  },
};

// Popper's flip keeps to the side asked for when the panel fits on neither: take the one with more room.
const roomierSide: Modifier<"roomierSide", { boundary?: Boundary }> = {
  name: "roomierSide",
  enabled: true,
  phase: "main",
  requires: ["flip"],
  fn: ({ state, options }) => {
    const [side, alignment] = state.placement.split("-");
    if (side !== "top" && side !== "bottom") return;
    const other = side === "top" ? "bottom" : "top";
    const placement = (alignment ? `${other}-${alignment}` : other) as Placement;
    const here = detectOverflow(state, { ...options, padding: 8 })[side];
    if (here <= 0 || detectOverflow(state, { ...options, padding: 8, placement })[other] >= here) return;
    state.placement = placement;
    state.reset = true;
  },
};

// Flipping alone cannot fit a tall panel when neither side of the trigger has enough room.
// Keep its anchor and give the existing scrollable content the space in the chosen clipping boundary.
const fitAvailableHeight: Modifier<"fitAvailableHeight", { boundary?: Boundary }> = {
  name: "fitAvailableHeight",
  enabled: true,
  phase: "beforeWrite",
  requires: ["computeStyles"],
  fn: ({ state, options }) => {
    const overflow = detectOverflow(state, { ...options, padding: 8 });
    const side = state.placement.split("-")[0];
    const available =
      state.rects.popper.height -
      (side === "top"
        ? overflow.top
        : side === "bottom"
          ? overflow.bottom
          : Math.max(0, overflow.top) + Math.max(0, overflow.bottom));
    // The shell has two 4px margins and two 1px borders outside the content.
    Object.assign(state.styles.popper, { "--filter-content-height": `${Math.max(0, available - 10)}px` });
  },
};

/**
 * A filters' popover. Its button is Headless UI's Popover.Button itself: Enter or Space opens it, which it says
 * (aria-expanded), and Escape closes it, the focus back on the button. The panel follows the button: Tab goes into it
 * and through its controls, and Headless UI closes it as the focus moves on past them, not as it goes into a dialog
 * the panel opens.
 */
export function FiltersDropdown(props: Props) {
  const { t } = useTranslation();
  const {
    children,
    miniIcon,
    icon,
    title = t("common.filters"),
    placement,
    disabled = false,
    tabIndex,
    menuButton,
    isFiltersApplied = false,
  } = props;

  const [referenceElement, setReferenceElement] = useState<HTMLButtonElement | null>(null);
  const [popperElement, setPopperElement] = useState<HTMLElement | null>(null);

  // The panel is fixed, so to Popper only the window bounds it; the app's top bar is drawn over a part that reaches it.
  const boundary = referenceElement?.ownerDocument.getElementById("app-page") ?? undefined;
  const { styles, attributes } = usePopper(referenceElement, popperElement, {
    placement: placement ?? "auto",
    strategy: "fixed",
    modifiers: [
      { name: "flip", options: { boundary } },
      { ...roomierSide, options: { boundary } },
      { name: "preventOverflow", options: { boundary } },
      { ...fitAvailableHeight, options: { boundary } },
      followReference,
    ],
  });

  return (
    <Popover as="div">
      {({ open }) => (
        <>
          {menuButton ? (
            <Popover.Button as={React.Fragment}>
              <button
                type="button"
                ref={setReferenceElement}
                aria-label={title}
                disabled={disabled}
                tabIndex={tabIndex}
              >
                {menuButton}
              </button>
            </Popover.Button>
          ) : (
            // one button, named by the title, whose content follows the header's width: in a wide header the icon,
            // the title and the mark of the filters applied, in a narrow one the mini icon or the title
            <Popover.Button as={React.Fragment}>
              <Button
                ref={setReferenceElement}
                disabled={disabled}
                variant="secondary"
                tabIndex={tabIndex}
                className="@4xl:relative"
                size="lg"
                aria-label={title}
              >
                <span className="hidden @4xl:contents">
                  {/* the icon as the button's prependIcon shows it */}
                  {icon && cloneElement(icon, { className: "shrink-0 size-4", strokeWidth: 2 })}
                  <span className={`${open ? "text-primary" : "text-secondary"}`}>
                    <span>{title}</span>
                  </span>
                  {isFiltersApplied && (
                    <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-accent-primary" />
                  )}
                </span>
                <span className="contents @4xl:hidden">{miniIcon || title}</span>
              </Button>
            </Popover.Button>
          )}
          {/* Popper's transform is positioning, not motion: animate only opacity and the enter/leave translate. */}
          <Transition
            as={Fragment}
            enter="transition-[opacity,translate] ease-out duration-200"
            enterFrom="opacity-0 translate-y-1"
            enterTo="opacity-100 translate-y-0"
            leave="transition-[opacity,translate] ease-in duration-150"
            leaveFrom="opacity-100 translate-y-0"
            leaveTo="opacity-0 translate-y-1"
          >
            {/** translate-y-0 is a hack to create new stacking context. Required for safari  */}
            {/* The Transition takes the panel out of the page after its leave, so the panel keeps its place in Headless
                UI's state as the popover closes (unmount false): opened again during the leave, it would otherwise no
                longer close as the focus moves on past it. */}
            <Popover.Panel
              className="fixed z-10 translate-y-0"
              unmount={false}
              ref={setPopperElement}
              style={styles.popper}
              {...attributes.popper}
            >
              <div className="my-1 overflow-hidden rounded-sm border border-subtle bg-surface-1 shadow-raised-100">
                <div className="flex max-h-[min(30rem,var(--filter-content-height))] w-[18.75rem] flex-col overflow-hidden lg:max-h-[min(37.5rem,var(--filter-content-height))]">
                  {children}
                </div>
              </div>
            </Popover.Panel>
          </Transition>
        </>
      )}
    </Popover>
  );
}
