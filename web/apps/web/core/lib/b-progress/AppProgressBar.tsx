/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";
import { BProgress } from "@bprogress/core";
import { useNavigation } from "react-router";
import "@bprogress/core/css";

/** How the bar looks and moves, as BProgress takes it. */
const PROGRESS_CONFIG = {
  showSpinner: false,
  minimum: 0.1,
  speed: 400,
  trickleSpeed: 800,
  easing: "ease",
  trickle: true,
};

/** The bar at the top of the page for as long as a navigation is under way. It draws nothing of its own. */
export default function AppProgressBar(): null {
  const navigation = useNavigation();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedRef = useRef<boolean>(false);

  // Initialize BProgress once on mount
  useEffect(() => {
    BProgress.configure(PROGRESS_CONFIG);

    // Render the progress bar element in the DOM
    BProgress.render(true);

    // Cleanup on unmount
    return () => {
      if (BProgress.isStarted()) {
        BProgress.done();
      }
    };
  }, []);

  // Handle navigation state changes
  useEffect(() => {
    if (navigation.state === "idle") {
      // Navigation complete - clear any pending timer
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      // Complete progress if it was started
      if (startedRef.current) {
        BProgress.done();
        startedRef.current = false;
      }
    } else {
      // Navigation in progress (loading or submitting)
      // Only start if not already started and no timer pending
      if (timerRef.current === null && !startedRef.current) {
        timerRef.current = setTimeout((): void => {
          if (!BProgress.isStarted()) {
            BProgress.start();
            startedRef.current = true;
          }
          timerRef.current = null;
        }, 0);
      }
    }

    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        // for the navigation's next state to start it again
        timerRef.current = null;
      }
    };
  }, [navigation.state]);

  return null;
}
