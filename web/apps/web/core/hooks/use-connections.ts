/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext } from "react";
import { StoreContext } from "@/hooks/store/store-context";
import { useSessionSWR } from "@/lib/use-session-swr";

export const useConnectionService = () => useContext(StoreContext).connections;

export function useConnections() {
  const service = useConnectionService();
  return useSessionSWR(["CONNECTIONS"], () => service.list(), { dedupingInterval: 0 });
}

export function useApprovals() {
  const service = useConnectionService();
  return useSessionSWR(["APPROVALS"], () => service.approvals(), { dedupingInterval: 0 });
}
