// @vitest-environment jsdom
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ConnectionHistoryPage, ConnectionSummary } from "@nerve/api-client";
import { draw, host, click } from "@/lib/fake-dom";
import { signedIn, heldChange } from "@/lib/auth/fake-tab";
import { ApiError } from "@/lib/api-error";
import { ConnectionsPage } from "./connections";

const api = vi.hoisted(() => ({ history: vi.fn(), items: [] as ConnectionSummary[] }));
vi.mock("@/hooks/use-connections", () => ({
  useConnectionService: () => api,
  useApprovals: () => ({ data: { items: [] } }),
  useConnections: () => ({ data: { items: api.items } }),
}));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { email: "me@example.org" } }) }));
const button = (value: string) => host.querySelector<HTMLButtonElement>('button[value="' + value + '"]')!;
const page = (id: string, tool: string): ConnectionHistoryPage => ({
  retention_starts_at: "2026-12-01T00:00:00Z",
  next_cursor: null,
  data: [
    {
      id,
      connection_id: id,
      created_at: "2026-12-15T00:00:00Z",
      kind: "step",
      event: "ok",
      tool,
      action: "W.update",
      request_id: null,
      operation_id: null,
      step: 1,
      affected: 1,
    },
  ],
});
beforeEach(() => {
  vi.resetAllMocks();
  api.items = ["first", "second"].map((id) => ({
    id,
    version: 1,
    name: id,
    application: "Client",
    client_id: "public",
    workspace_id: "space",
    all_projects: true,
    future_read: true,
    persistent: false,
    projects: [],
    tools: [],
    rights: [],
    created_at: "2026-01-01",
    expires_at: "2030-01-01",
  }));
});

it("clears history on a login change and ignores the previous login's delayed response", async () => {
  const delayed = heldChange<ConnectionHistoryPage>();
  api.history.mockReturnValue(delayed.sent);
  await draw(<ConnectionsPage />);
  await click(button("all-history"));
  expect(api.history).toHaveBeenCalledTimes(1);
  await act(async () => {
    signedIn("other");
    delayed.answer(page("first", "earlier_actions"));
  });
  expect(host.textContent).not.toContain("earlier_actions");
  expect(host.querySelector('[data-testid="connection-history"]')).toBeNull();
});

it("keeps the selected connection when an earlier request returns last", async () => {
  const delayed = heldChange<ConnectionHistoryPage>();
  api.history.mockReturnValueOnce(delayed.sent).mockResolvedValueOnce(page("second", "fresh_action"));
  await draw(<ConnectionsPage />);
  const controls = host.querySelectorAll<HTMLButtonElement>('button[value="history"]');
  await click(controls[0]!);
  await click(controls[1]!);
  await act(async () => delayed.answer(page("first", "earlier_actions")));
  expect(host.textContent).toContain("fresh_action");
  expect(host.textContent).not.toContain("earlier_actions");
  expect(api.history.mock.calls[1][0].connection_id).toBe("second");
});

it("distinguishes absent records, access denial and timeouts from a result not yet confirmed", async () => {
  api.history
    .mockResolvedValueOnce({ ...page("first", "old"), data: [] })
    .mockRejectedValueOnce(new ApiError(403, undefined))
    .mockRejectedValueOnce(new ApiError(504, undefined));
  const unknown = page("first", "not_finished");
  unknown.data[0] = { ...unknown.data[0]!, kind: "settlement", event: "unknown", step: 0 };
  api.history.mockResolvedValueOnce(unknown);
  await draw(<ConnectionsPage />);
  await click(button("all-history"));
  expect(host.querySelector('[data-testid="history-empty"]')).toBeTruthy();
  await click(button("history-apply"));
  expect(host.querySelector('[data-history-error="denied"]')).toBeTruthy();
  await click(button("history-apply"));
  expect(host.querySelector('[data-history-error="timeout"]')).toBeTruthy();
  await click(button("history-apply"));
  expect(host.querySelector('[data-history-event="unknown"]')).toBeTruthy();
});
