/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useRef, useState } from "react";
import { useOutsideClickDetector } from "@nerve/hooks";

type UseExpandableSearchOptions = {
  onClose?: () => void;
};

/**
 * Custom hook for expandable search input behavior
 * Handles focus management to prevent unwanted opening on programmatic focus restoration
 * Opens on click, typing, or as it is asked to (openAndFocus: the page's search command)
 */
export const useExpandableSearch = (options?: UseExpandableSearchOptions) => {
  const { onClose } = options || {};

  // states
  const [isOpen, setIsOpen] = useState(false);

  // refs
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasClickedRef = useRef<boolean>(false);

  // The box gives its focus to the element around it (focusable by script: tabIndex -1), not to nobody: a dialog that
  // closes gives the focus to the last element to have had it, and the page's shortcuts would be typed into the box.
  const handleClose = useCallback(() => {
    setIsOpen(false);
    if (document.activeElement === inputRef.current) containerRef.current?.focus({ preventScroll: true });
    onClose?.();
  }, [onClose]);

  // Outside click handler - memoized to prevent unnecessary re-registrations
  const handleOutsideClick = useCallback(() => {
    if (isOpen) {
      handleClose();
    }
  }, [isOpen, handleClose]);

  // Outside click detection
  useOutsideClickDetector(containerRef, handleOutsideClick);

  // Track explicit clicks
  const handleMouseDown = useCallback(() => {
    wasClickedRef.current = true;
  }, []);

  // Open on explicit clicks, not programmatic focus restoration
  const handleFocus = useCallback(() => {
    if (wasClickedRef.current) {
      setIsOpen(true);
      wasClickedRef.current = false;
    }
  }, []);

  const openAndFocus = useCallback(() => {
    setIsOpen(true);
    inputRef.current?.focus();
  }, []);

  // Helper to open panel (for typing/onChange)
  const openPanel = useCallback(() => {
    if (!isOpen) {
      setIsOpen(true);
    }
  }, [isOpen]);

  return {
    // State
    isOpen,
    setIsOpen,

    // Refs
    containerRef,
    inputRef,

    // Handlers
    handleClose,
    handleMouseDown,
    handleFocus,
    openPanel,
    openAndFocus,
  };
};
