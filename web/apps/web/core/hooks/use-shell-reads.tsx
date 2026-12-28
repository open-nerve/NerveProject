/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
// lib
import type { PageRead } from "@/lib/page-read";

/** The directories a workspace's shell and a project's read for every page inside them. */
type Directory =
  | "workspaceMembers"
  | "workspacePreferences"
  | "projects"
  | "workspaceStates"
  | "projectPreferences"
  | "labels"
  | "members"
  | "states"
  | "cycles"
  | "modules";

/** Those reads, by what each reads; a project's only inside its pages. */
export type ShellReads = Partial<Record<Directory, PageRead>>;

const ShellReadsContext = createContext<ShellReads>({});

const sameReads = (one: ShellReads, other: ShellReads) => {
  const names = Object.keys({ ...one, ...other }) as Directory[];
  return names.every((name) => one[name]?.error === other[name]?.error && one[name]?.mutate === other[name]?.mutate);
};

/**
 * The shell's reads around a page: what the page draws from their directories it says could not be read by them (ReadGate,
 * and the line of a page's list of work items, IssueListFrame), as no page makes them itself.
 */
export const useShellReads = (): ShellReads => useContext(ShellReadsContext);

/**
 * Gives the pages inside a shell its reads, a project's beside the workspace's around it. They stay the same object
 * until one fails or no longer does, so that the shell drawn again draws none of its pages.
 */
export function ShellReadsProvider({ reads, children }: { reads: ShellReads; children: ReactNode }) {
  const around = useShellReads();
  const [held, setHeld] = useState(reads);
  if (!sameReads(held, reads)) setHeld(reads);
  const value = useMemo(() => ({ ...around, ...held }), [around, held]);
  return <ShellReadsContext.Provider value={value}>{children}</ShellReadsContext.Provider>;
}
