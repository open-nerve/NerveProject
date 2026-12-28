/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext } from "react";
import { RowCapabilitiesContext } from "./row-capabilities-context";

/** What the list page gives its rows (RowCapabilitiesProvider): one new to a row is a member there, handed on by none. */
export function useRowCapabilities() {
  const capabilities = useContext(RowCapabilitiesContext);
  if (!capabilities) throw new Error("A row of a list page must be used within RowCapabilitiesProvider");
  return capabilities;
}
