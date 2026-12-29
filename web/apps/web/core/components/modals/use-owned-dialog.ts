/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useMemo } from "react";

type Toggle = (value?: boolean) => void;
/** The host that a dialog is now of, by what opens and closes it in its session's store. */
const owners = new WeakMap<Toggle, object>();

/**
 * Has the caller be the host of the dialog that toggle opens and closes, for as long as scope is the same: what it was
 * opened on, and the caller's permission there. The dialog closes with that. A host before this one has no more say in
 * it: owns tells, at any time, whether it is still this one's, and close does nothing once it is not.
 */
export function useOwnedDialog(toggle: Toggle, scope: string) {
  const owner = useMemo(() => ({ toggle, scope }), [toggle, scope]);
  useLayoutEffect(() => {
    if (owners.has(toggle)) toggle(false);
    owners.set(toggle, owner);
    return () => {
      if (owners.get(toggle) !== owner) return;
      owners.delete(toggle);
      toggle(false);
    };
  }, [toggle, owner]);
  const owns = () => owners.get(toggle) === owner;
  return {
    owns,
    close: () => {
      if (owns()) toggle(false);
    },
  };
}
