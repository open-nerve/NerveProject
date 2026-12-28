/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext, useContext, type ReactNode } from "react";

/** Whether what renders here is in the page's main landmark already. */
const InMain = createContext(false);

/**
 * The page's own content, beside its navigation: its main landmark, of which a page has one, for a screen reader to go
 * to. A screen that is the whole of one page and a part of another (nerve out of reach) is one where it is the whole.
 */
export function PageMain({ children, className }: { children: ReactNode; className?: string }) {
  const within = useContext(InMain);
  if (within) return <div className={className}>{children}</div>;
  return (
    <InMain.Provider value={true}>
      <main className={className}>{children}</main>
    </InMain.Provider>
  );
}
