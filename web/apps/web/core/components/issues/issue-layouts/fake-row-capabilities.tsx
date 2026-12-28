/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useMemo, type ReactNode } from "react";
import { RowCapabilitiesContext, type RowCapabilities } from "./row-capabilities-context";

const PLAIN = { displayProperties: {}, canEditProperties: () => true, quickActions: () => null };

/** The rows of a layout mounted without its root, given what is asked: else plain ones, which show no property. */
export function FakeRows(props: Partial<RowCapabilities> & { children: ReactNode }) {
  const { displayProperties, canEditProperties, quickActions } = { ...PLAIN, ...props };
  const rows = useMemo(
    () => ({ displayProperties, canEditProperties, updateIssue: undefined, quickActions }),
    [displayProperties, canEditProperties, quickActions]
  );
  return <RowCapabilitiesContext.Provider value={rows}>{props.children}</RowCapabilitiesContext.Provider>;
}
