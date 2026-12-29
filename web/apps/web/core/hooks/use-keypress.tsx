/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";
import { isComposing } from "@nerve/utils";

/**
 * Calls callback at each press of key that nothing on the page keeps for itself. It listens on the window: React's root
 * and Base UI's layers listen on the document, where one of them cannot keep a key from a listener beside it. What stops
 * the key there (stopPropagation), as a calendar, a menu or a tooltip does with the Escape that closes it, wherever the
 * focus is, has it to itself.
 */
const useKeypress = (key: string, callback: (event: KeyboardEvent) => void) => {
  // Keep the latest callback in a ref so callers can pass an inline arrow
  // without tearing down and re-adding the listener every render.
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      // a key an input method takes (an Escape that ends a composition) is the method's, not the page's
      if (isComposing(event)) return;
      if (event.key === key) {
        callbackRef.current(event);
      }
    };

    window.addEventListener("keydown", handleKeydown);

    return () => {
      window.removeEventListener("keydown", handleKeydown);
    };
  }, [key]);
};

export default useKeypress;
