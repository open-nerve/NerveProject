/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, useRef } from "react";
import { autorun } from "mobx";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// hooks
import { usePowerK } from "@/hooks/store/use-power-k";
// lib
import { detectContextFromURL } from "@/lib/power-k/context-detector";
import { ShortcutHandler } from "@/lib/power-k/shortcut-handler";
import type { TPowerKContext } from "@/lib/power-k/types";
// local imports
import { ShortcutsModal } from "./ui/modal/shortcuts-root";

type GlobalShortcutsProps = {
  context: TPowerKContext;
};

/**
 * Global shortcuts component - sets up keyboard listeners and context detection
 * Mounted by ProjectsAppPowerKProvider, one for each layout that renders it: the workspace's projects and settings
 * layouts (within the workspace's content, keyed by the workspace) and the profile settings' layout
 */
export const GlobalShortcutsProvider = observer(function GlobalShortcutsProvider(props: GlobalShortcutsProps) {
  const { context } = props;
  // router
  const params = useParams();
  // store hooks
  const { commandRegistry, isShortcutsListModalOpen, setActiveContext, togglePowerKModal, toggleShortcutsListModal } =
    usePowerK();
  // The shortcuts list's open flag is the power-K store's, which outlives the workspace's keyed content (v0 design 7.7,
  // state keyed by id): this host closes it as it unmounts with that content, before the next page paints, so a switch,
  // a Back or Forward too, never opens it again in another workspace.
  useLayoutEffect(() => () => toggleShortcutsListModal(false), [toggleShortcutsListModal]);

  // Detect context from URL and update store
  useEffect(() => {
    const detected = detectContextFromURL(params);
    setActiveContext(detected);
  }, [params, setActiveContext]);

  // Two commands offered at once with the same keys are a mistake: said as soon as they are, before anyone presses them
  useEffect(
    () =>
      autorun(() => {
        const shared = commandRegistry.getSharedKeys(context);
        if (shared.length > 0) console.error(`Keys that several commands of the page have: ${shared.join("; ")}`);
      }),
    [commandRegistry, context]
  );

  // Store context in ref to avoid recreation on context changes
  const contextRef = useRef(context);
  useEffect(() => {
    contextRef.current = context;
  }, [context]);

  // Store handler in ref to avoid recreation on context changes
  const handlerRef = useRef<ShortcutHandler | null>(null);

  // Setup global shortcut handler - only recreate when commandRegistry or togglePowerKModal changes
  useEffect(() => {
    // Clean up previous handler if it exists
    if (handlerRef.current) {
      document.removeEventListener("keydown", handlerRef.current.handleKeyDown);
      handlerRef.current.destroy();
    }

    // Create new handler with function that reads from ref
    handlerRef.current = new ShortcutHandler(
      commandRegistry,
      () => contextRef.current,
      () => togglePowerKModal(true)
    );

    document.addEventListener("keydown", handlerRef.current.handleKeyDown);

    return () => {
      if (handlerRef.current) {
        document.removeEventListener("keydown", handlerRef.current.handleKeyDown);
        handlerRef.current.destroy();
        handlerRef.current = null;
      }
    };
  }, [commandRegistry, togglePowerKModal]);

  return <ShortcutsModal isOpen={isShortcutsListModalOpen} onClose={() => toggleShortcutsListModal(false)} />;
});
