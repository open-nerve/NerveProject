// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { acme, detailOf, intakeIssueOf, loadList, open, pageOf } from "@/store/issue/intake/fake-intake";
import type { DeclineIssueModal } from "../modals/decline-issue-modal";
import type { DeleteIntakeIssueModal } from "../modals/delete-issue-modal";
import type { IntakeDetail } from "./detail";
import { alert, body, click, fixture, held, host, modal, readOf, type Read, region } from "./fake-detail-region";
import { select, selected, settled, shown, status, tab } from "./fake-detail-region";
import type { IntakeMobileHeader } from "./header/mobile";
import type { IntakeHeader } from "./header/root";

// The detail region of a project's intake page (P5a spec 2.5–2.8; re-94 m4): a region named so and focusable, around
// the selected work item, which each selection reads by a read of its own; nerve refusing it, or answering one not in
// the intake, clears the selection (replace) and says why once; any other failure keeps it, with a retry. The header,
// the detail and the modals are stand-ins here, the action model, the detail host, the stores and SWR are real; the
// work item's read (useIssueOperations' fetch) is held until a test answers it. The router is the browser's (jsdom's).
// The page and its stand-ins are the fixture's (fake-detail-region.tsx).

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/store/use-issue-detail", async (original) => ({
  ...(await original<typeof import("@/hooks/store/use-issue-detail")>()),
  useIssueDetail: () => tab.app.issue.issueDetail,
}));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => tab.app.projectRoot.project }));
vi.mock("@/hooks/store/user", () => ({
  useUser: () => tab.app.user,
  useUserPermissions: () => tab.app.user.permission,
}));
vi.mock("@/lib/use-session-swr", async (original) => {
  const real = await original<typeof import("@/lib/use-session-swr")>();
  return {
    ...real,
    useSessionSWR: (...args: Parameters<typeof real.useSessionSWR>) => {
      fixture.swr.push([args[0], args[2]]);
      return real.useSessionSWR(...args);
    },
  };
});
vi.mock("@/components/issues/issue-detail/use-issue-operations", async (original) => ({
  ...(await original<typeof import("@/components/issues/issue-detail/use-issue-operations")>()),
  useIssueOperations: () => ({
    fetch: (_ws: string, _project: string, id: string) =>
      new Promise<void>((resolve, reject) =>
        fixture.reads.push({
          id,
          answer: (detail) => {
            tab.app.issue.issues.acceptRead(detail, tab.app.issue.captureRead());
            resolve();
          },
          fail: reject,
        })
      ),
  }),
}));
// the stand-ins below are drawn by fixture.draw, the fixture's (fake-detail-region.tsx)
vi.mock("./detail", () => ({
  IntakeDetail: (props: ComponentProps<typeof IntakeDetail>) => fixture.draw("detail", props.issueId),
}));
vi.mock("./header/root", () => ({
  IntakeHeader: (props: ComponentProps<typeof IntakeHeader>) => fixture.draw("wide", props.issueId, props.actions),
}));
vi.mock("./header/mobile", () => ({
  IntakeMobileHeader: (props: ComponentProps<typeof IntakeMobileHeader>) =>
    fixture.draw("narrow", props.issueId, props.actions),
}));
vi.mock("../modals/decline-issue-modal", () => ({
  DeclineIssueModal: (props: ComponentProps<typeof DeclineIssueModal>) =>
    fixture.draw("decline", undefined, undefined, props.onSubmit),
}));
vi.mock("../modals/delete-issue-modal", () => ({
  DeleteIntakeIssueModal: (props: ComponentProps<typeof DeleteIntakeIssueModal>) =>
    fixture.draw("delete", undefined, undefined, props.onSubmit),
}));
vi.mock("../modals/snooze-issue-modal", () => ({ IntakeIssueSnoozeModal: () => fixture.draw("snooze") }));
vi.mock("../modals/select-duplicate", () => ({ SelectDuplicateIntakeIssueModal: () => fixture.draw("duplicate") }));
vi.mock("@/components/issues/issue-modal/modal", () => ({ CreateUpdateIssueModal: () => fixture.draw("accept") }));

describe("IntakeContentRoot, the detail region", () => {
  it("is a region named the detail and focusable, around its read's loading and then the work item, in the detail host", async () => {
    await readOf("i-x");
    expect(region()?.getAttribute("tabindex")).toBe("-1");
    expect(region()?.contains(status())).toBe(true);
    expect(status()?.textContent).toBe("common.loading");
    await shown();
    expect(region()?.contains(body())).toBe(true);
    expect(body()?.dataset.host).toBe("true");
    expect(status()).toBeNull();
  });

  it("reads the selected work item by its own key, its mount and reconnect reads off, once each time it is selected", async () => {
    await shown();
    const identity = tab.app.issue.permissionReads.identity(acme.id, ["p-web"], true);
    const reads = fixture.swr.filter(([fetch]) => (fetch as string[] | null)?.[0] === "intake-issue");
    expect(reads.length).toBeGreaterThan(0);
    for (const [fetch, config] of reads) {
      expect(fetch).toEqual(["intake-issue", identity, "acme", "p-web", "i-x"]);
      expect(config).toEqual({ revalidateOnMount: false, revalidateOnReconnect: false });
    }
    await select("i-y");
    await shown("i-y");
    // selected again, the work item is read again, though SWR holds its answer
    await select("i-x");
    await shown("i-x", 2);
    expect(fixture.reads.map((read) => read.id)).toEqual(["i-x", "i-y", "i-x"]);
  });

  it("clears the selection (replace) and says why once its own read is refused, never by a refusal SWR keeps (re-94 m4)", async () => {
    (await readOf("i-x")).fail(refusal(404, "issue.not_found"));
    await settled();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.issue_not_found" }]);
    expect(held.where).toEqual({ search: "?currentTab=open", type: "REPLACE" });
    expect(host.querySelector("[data-nothing]")).not.toBeNull();

    // selected again: SWR keeps the refusal, the selection waits for its own read, which gives the work item
    await select("i-x");
    await readOf("i-x", 2);
    await settled();
    expect(selected()).toBe("i-x");
    expect(status()?.textContent).toBe("common.loading");
    expect(toasts).toHaveLength(1);
    await shown("i-x", 2);
    expect(toasts).toHaveLength(1);
    expect(held.where?.type).toBe("PUSH");
  });

  it.each<[string, (read: Read) => void]>([
    ["is refused as not found", (read) => read.fail(refusal(404, "issue.not_found"))],
    ["answers it out of the intake", (read) => read.answer(detailOf("x", { intake: null }))],
  ])(
    "takes the work item out of the intake's lists once its read %s, so that the page selects another row",
    async (_, settle) => {
      await act(
        async () =>
          void (await loadList(tab.nerve, tab.store, "p-web", open, pageOf([intakeIssueOf("x"), intakeIssueOf("y")])))
      );
      settle(await readOf("i-x"));
      await settled();
      expect(held.where).toEqual({ search: "?currentTab=open", type: "REPLACE" });
      expect(tab.store.getList("p-web", open)).toEqual(pageOf([intakeIssueOf("y")], null, 1));
    }
  );

  it("clears the selection (replace) and says why once its read answers a work item not in the intake", async () => {
    (await readOf("i-x")).answer(detailOf("x", { intake: null }));
    await settled();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.issue_intake_not_found" }]);
    expect(held.where).toEqual({ search: "?currentTab=open", type: "REPLACE" });
  });

  it("shows any other failure with its retry, keeping the selection; the retry reads again", async () => {
    (await readOf("i-x")).fail(refusal(503, "service.unavailable"));
    await settled();
    expect(region()?.contains(alert())).toBe(true);
    expect(selected()).toBe("i-x");
    expect(toasts).toEqual([]);
    await click("common.retry");
    await shown("i-x", 2);
    expect(alert()).toBeNull();
    expect(selected()).toBe("i-x");
  });

  it("is a detail of its own for each selection: a modal open on one is not open on the next", async () => {
    await shown();
    await click("wide decline");
    expect(modal("decline")).not.toBeNull();
    await select("i-y");
    expect(modal("decline")).toBeNull();
    await shown("i-y");
    expect(modal("decline")).toBeNull();
  });

  it("keeps the header, the detail and an open modal while the work item is read again (R34)", async () => {
    await shown();
    await click("wide decline");
    const drawn = () => [region(), host.querySelector("[data-header]"), body(), modal("decline")];
    const before = drawn();
    expect(before).not.toContain(null);
    const again = tab.app.issue.issues.refreshAuthoritative("i-x");
    await act(async () => until(() => tab.nerve.to("/api/v0/issues/i-x").length === 1, "the read again"));
    expect(drawn()).toEqual(before);
    tab.nerve
      .to("/api/v0/issues/i-x")[0]!
      .answer(json(200, detailOf("x", { intake: { status: "declined", snoozed_till: null, duplicate_to_id: null } })));
    await act(async () => void (await again));
    expect(drawn()).toEqual(before);
  });

  it("keeps the region and an open modal once a read again that failed withdraws the header and the detail (R34)", async () => {
    await shown();
    await click("wide decline");
    const again = tab.app.issue.issues.refreshAuthoritative("i-x").catch(() => undefined);
    await act(async () => until(() => tab.nerve.to("/api/v0/issues/i-x").length === 1, "the read again"));
    tab.nerve.to("/api/v0/issues/i-x")[0]!.answer(problem(503, "service.unavailable"));
    await act(async () => void (await again));
    expect(host.querySelector("[data-header]")).toBeNull();
    expect(body()).toBeNull();
    expect(region()).not.toBeNull();
    expect(modal("decline")).not.toBeNull();
    expect(selected()).toBe("i-x");
  });

  it("clears the selection (replace) and says why once a later read finds the work item gone", async () => {
    await shown();
    const again = tab.app.issue.issues.refreshAuthoritative("i-x");
    await act(async () => until(() => tab.nerve.to("/api/v0/issues/i-x").length === 1, "the read again"));
    tab.nerve.to("/api/v0/issues/i-x")[0]!.answer(problem(404, "issue.not_found"));
    await act(async () => void (await again));
    await settled();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.issue_not_found" }]);
    expect(held.where).toEqual({ search: "?currentTab=open", type: "REPLACE" });
  });

  it("clears the selection (replace) and says nerve's refusal once a later read is refused", async () => {
    await shown();
    const again = tab.app.issue.issues.refreshAuthoritative("i-x").catch(() => undefined);
    await act(async () => until(() => tab.nerve.to("/api/v0/issues/i-x").length === 1, "the read again"));
    tab.nerve.to("/api/v0/issues/i-x")[0]!.answer(problem(403, "forbidden"));
    await act(async () => void (await again));
    await settled();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
    expect(held.where).toEqual({ search: "?currentTab=open", type: "REPLACE" });
  });

  it("clears the selection (replace) and says why once a deletion confirmed elsewhere drops the work item", async () => {
    await shown();
    // a deletion that is not this detail's, confirmed without a read again: the work item is dropped, not missing
    const store = tab.app.issue;
    const deleted = store.writes.deleteIssue("i-x", store.scope("acme", "p-web"));
    await act(async () => until(() => tab.nerve.calls.length === 1, "the delete"));
    expect(tab.nerve.calls[0]).toMatchObject({ method: "DELETE", path: "/api/v0/issues/i-x" });
    tab.nerve.calls[0]!.answer(noContent());
    await act(async () => void (await deleted));
    await settled();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.issue_not_found" }]);
    expect(held.where).toEqual({ search: "?currentTab=open", type: "REPLACE" });
  });

  it("clears the selection (replace) once the caller's delete is confirmed, never saying it cannot read it", async () => {
    await shown();
    await click("wide delete");
    await click("confirm delete");
    await act(async () => until(() => tab.nerve.calls.length === 1, "the delete"));
    expect(tab.nerve.calls[0]).toMatchObject({ method: "DELETE", path: "/api/v0/intake-issues/i-x" });
    tab.nerve.calls[0]!.answer(noContent());
    await act(async () => until(() => tab.nerve.calls.length === 2, "the read again"));
    expect(tab.nerve.calls[1]).toMatchObject({ method: "GET", path: "/api/v0/issues/i-x" });
    tab.nerve.calls[1]!.answer(problem(404, "issue.not_found"));
    await settled();
    expect(held.where).toEqual({ search: "?currentTab=open", type: "REPLACE" });
    expect(toasts).toEqual([]);
  });
});
