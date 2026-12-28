/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { cn, isComposing } from "@nerve/utils";
import { usePlatformOS } from "../../hooks/use-platform-os";
import { ContextMenuItem } from "./item";

export type TContextMenuItem = {
  key: string;
  customContent?: React.ReactNode;
  title?: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action: () => void;
  shouldRender?: boolean;
  closeOnClick?: boolean;
  disabled?: boolean;
  className?: string;
  iconClassName?: string;
};
type ContextMenuProps = {
  parentRef: React.RefObject<HTMLElement | null>;
  items: TContextMenuItem[];
  portalContainer?: Element | null;
  /** The menu's own look, beside or in place of every menu's. */
  panelClassName?: string;
  /** Whether a finger held on the parent opens it too: a list's rows, which a finger scrolls and drags, say not. */
  longPress?: boolean;
};

/**
 * How long a finger is held for a long press, how far it may stray meanwhile, in pixels, and for how long a press beside
 * the menu it opened closes nothing: the finger is on what lies over the page by then, and browsers make a press there
 * of its being lifted.
 */
const LONG_PRESS = { ms: 500, stray: 10, grace: 500 };

function enabledItems(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)'));
}
function ContextMenuWithoutPortal({ parentRef, items, panelClassName, longPress }: ContextMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const openedByKeyboard = useRef(false);
  const graceUntil = useRef(0);
  const { isMobile } = usePlatformOS();
  const handleClose = useCallback(() => {
    setIsOpen(false);
    if (returnFocus.current?.isConnected && !returnFocus.current.closest('[inert], [aria-hidden="true"]'))
      returnFocus.current.focus();
  }, []);
  useEffect(() => {
    const parent = parentRef.current,
      panel = contextMenuRef.current;
    if (!parent || !panel) return;
    const open = (x: number, y: number, target: EventTarget | null, byKeyboard = false) => {
      openedByKeyboard.current = byKeyboard;
      // Safari can leave focus elsewhere on right click; the invoked control owns the return, not that old focus, and
      // where none was, the parent's link does.
      const trigger =
        target instanceof Element ? target.closest<HTMLElement>("a[href], button:not(:disabled), [tabindex]") : null;
      const old = document.activeElement instanceof HTMLElement ? document.activeElement : parent;
      returnFocus.current =
        trigger && parent.contains(trigger) ? trigger : (parent.querySelector<HTMLElement>("a[href]") ?? old);
      setPosition({
        x: Math.max(0, Math.min(x, window.innerWidth - panel.clientWidth)),
        y: Math.max(0, Math.min(y, window.innerHeight - panel.clientHeight)),
      });
      setIsOpen(true);
    };
    const contextmenu = (event: MouseEvent) => {
      if (isMobile && !longPress) return;
      event.preventDefault();
      event.stopPropagation();
      open(event.clientX, event.clientY, event.target);
    };
    // Safari says nothing of a long press: it has no contextmenu for a finger
    let held: ReturnType<typeof setTimeout> | undefined;
    let from = { x: 0, y: 0 };
    const release = () => clearTimeout(held);
    const touchstart = (event: TouchEvent) => {
      release();
      const [touch] = event.touches;
      if (!touch || event.touches.length > 1) return;
      from = { x: touch.clientX, y: touch.clientY };
      held = setTimeout(() => {
        graceUntil.current = Date.now() + LONG_PRESS.grace;
        open(from.x, from.y, event.target);
      }, LONG_PRESS.ms);
    };
    const touchmove = ({ touches: [touch] }: TouchEvent) => {
      if (!touch || Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > LONG_PRESS.stray) release();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (isComposing(event) || !(event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) return;
      event.preventDefault();
      event.stopPropagation();
      const box = parent.getBoundingClientRect();
      open(box.left, box.bottom, event.target, true);
    };
    parent.addEventListener("contextmenu", contextmenu);
    parent.addEventListener("keydown", keyboard);
    if (longPress) {
      parent.addEventListener("touchstart", touchstart, { passive: true });
      parent.addEventListener("touchmove", touchmove, { passive: true });
      parent.addEventListener("touchend", release);
      parent.addEventListener("touchcancel", release);
    }
    return () => {
      release();
      parent.removeEventListener("contextmenu", contextmenu);
      parent.removeEventListener("keydown", keyboard);
      parent.removeEventListener("touchstart", touchstart);
      parent.removeEventListener("touchmove", touchmove);
      parent.removeEventListener("touchend", release);
      parent.removeEventListener("touchcancel", release);
    };
  }, [isMobile, longPress, parentRef]);
  useLayoutEffect(() => {
    const panel = contextMenuRef.current;
    if (!isOpen || !panel) return;
    // one that a pointer opened has the keyboard on none of its items until an arrow comes to one: Enter chooses nothing
    const first = openedByKeyboard.current ? enabledItems(panel)[0] : undefined;
    (first ?? panel).focus();
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return;
    const outside = (event: MouseEvent) => {
      if (Date.now() < graceUntil.current) return;
      if (event.target instanceof Node && !contextMenuRef.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", outside, true);
    return () => document.removeEventListener("mousedown", outside, true);
  }, [isOpen]);
  return (
    // Kept for measurement. Closed, no item participates in Tab or the accessibility tree.
    <div
      inert={!isOpen}
      aria-hidden={!isOpen}
      className={cn(
        "pointer-events-none fixed top-0 left-0 z-30 h-screen w-screen cursor-default opacity-0 transition-opacity",
        { "pointer-events-auto opacity-100": isOpen }
      )}
      // A finger still held after its long press opened the menu has the browser's own contextmenu come to what lies
      // over the page by then: it opens no second menu, and the focus it took goes back to this one.
      onContextMenu={(event) => {
        event.preventDefault();
        if (!contextMenuRef.current?.contains(document.activeElement)) contextMenuRef.current?.focus();
      }}
    >
      <div
        ref={contextMenuRef}
        role="menu"
        tabIndex={-1}
        className={cn(
          "vertical-scrollbar fixed scrollbar-sm max-h-72 min-w-[12rem] overflow-y-scroll rounded-md border-[0.5px] border-subtle-1 bg-surface-1 px-2 py-2.5 outline-none",
          panelClassName
        )}
        style={{ top: position.y, left: position.x }}
        data-context-menu="true"
        onKeyDown={(event) => {
          if (isComposing(event.nativeEvent)) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            handleClose();
            return;
          }
          if (event.key === "Tab") {
            setIsOpen(false);
            return;
          }
          const buttons = enabledItems(event.currentTarget);
          const current = buttons.findIndex((button) => button === document.activeElement);
          const next =
            event.key === "ArrowDown"
              ? (current + 1) % buttons.length
              : event.key === "ArrowUp"
                ? (current <= 0 ? buttons.length : current) - 1
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? buttons.length - 1
                    : undefined;
          if (next !== undefined) {
            event.preventDefault();
            event.stopPropagation();
            buttons[next]?.focus();
          }
        }}
      >
        {items
          .filter((item) => item.shouldRender !== false)
          .map((item) => (
            <ContextMenuItem key={item.key} item={item} handleClose={handleClose} />
          ))}
      </div>
    </div>
  );
}
export function ContextMenu(props: ContextMenuProps) {
  const menu = <ContextMenuWithoutPortal {...props} />;
  const portal = props.portalContainer ?? document.querySelector("#context-menu-portal");
  return portal ? ReactDOM.createPortal(menu, portal) : menu;
}
