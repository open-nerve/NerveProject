/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext } from "react";
import type { SessionStore } from "@/store/session.store";
import { StoreContext } from "./store-context";

/** Whether the page's session is still the tab's, and what its caller's permissions were when. */
export const useSession = (): SessionStore => useContext(StoreContext).session;
