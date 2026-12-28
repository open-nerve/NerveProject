// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createRef, type ComponentProps } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { SWRConfig } from "swr";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueIntake } from "@nerve/api-client";
import type { EmptyStateCompact, EmptyStateDetailed } from "@nerve/propel/empty-state";
import { button, click, find, root, settle } from "@/lib/fake-dom";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { refusal } from "@/lib/fake-refusal";
import { StoreContext } from "@/hooks/store/store-context";
import { detailOf } from "@/store/issue/intake/fake-intake";
import type { CreateUpdateIssueModal } from "@/components/issues/issue-modal/modal";
import { answer, callTo, chooseFromMenu, detailRegion, page, shown, useIntakePageFixture } from "../fake-intake-page";
import { IntakeContentRoot } from "./root";
import type { IntakeSelectionPort } from "./selection-port";

// The detail region of a work item of a project's intake embedded in the notifications page's preview (P5b spec 2.5,
// R17, R30): its port the embed's, no intake page around it. Its headers draw no navigation (no previous, next or list
// toggle), and no Close, which is the preview's, over it, in none of its states: its read in flight or failed, the work
// item shown, a triage's read again failed; a triage nerve confirmed leaves the selection where it is, the
// focus on the new header's primary action, else on the embed's region; a deletion leaves it (the port's leave). Open
// is offered on every status while the project's intake is on (off, header.test.tsx): an item not accepted opens in the
// intake page, selected in the tab that lists it, one accepted in the browse page; copy copies the browse page's
// address still. The stores, the headers, the action model and
// the modals are real (the accept modal's form a stand-in), nerve a fake; the session is fake-intake-page.tsx's.

const held = vi.hoisted(() => ({ copy: vi.fn(), where: "", fails: [] as ((error: unknown) => void)[] }));
vi.mock("@nerve/propel/empty-state", () => ({
  EmptyStateCompact: (props: ComponentProps<typeof EmptyStateCompact>) => <p>{props.title}</p>,
  EmptyStateDetailed: (props: ComponentProps<typeof EmptyStateDetailed>) => <p>{props.title}</p>,
}));
vi.mock("@nerve/utils", async (original) => ({
  ...(await original<typeof import("@nerve/utils")>()),
  copyUrlToClipboard: held.copy,
}));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("@/hooks/store/user/use-user-profile", () => ({
  useUserProfile: () => ({ data: { start_of_the_week: 1 } }),
}));
vi.mock("@/components/issues/issue-detail/use-issue-operations", async (original) => ({
  ...(await original<typeof import("@/components/issues/issue-detail/use-issue-operations")>()),
  useIssueOperations: () => ({
    fetch: (_ws: string, _project: string, id: string) =>
      new Promise<void>((resolve, reject) => {
        held.fails.push(reject);
        page.reads.push({
          id,
          answer: (detail) => {
            page.tab.app.issue.issues.acceptRead(detail, page.tab.app.issue.captureRead());
            resolve();
          },
        });
      }),
  }),
}));
vi.mock("@/components/intake/content/detail", () => ({ IntakeDetail: () => <p data-body /> }));
// the accept modal's form: its one button accepts the work item, then closes the modal (accept.test.tsx is its own)
vi.mock("@/components/issues/issue-modal/modal", () => ({
  CreateUpdateIssueModal: (props: ComponentProps<typeof CreateUpdateIssueModal>) => (
    <div role="dialog" aria-label="accept">
      <button
        type="button"
        onClick={async () => {
          if (props.kind === "accept") await props.onAccept();
          props.onClose();
        }}
      >
        confirm accept
      </button>
    </div>
  ),
}));

useIntakePageFixture();

const TRIAGE = "/api/v0/intake-issues/i-x/triage";
const ISSUE = "/api/v0/issues/i-x";
const intakeOf = (status: IssueIntake["status"], snoozedTill: string | null = null): IssueIntake => ({
  status,
  snoozed_till: snoozedTill,
  duplicate_to_id: null,
});
const BROWSE = "/acme/browse/WEB-7";

/** The embed's port: its leave recorded, its region the detail region's element. */
const portOf = () =>
  ({
    kind: "embed",
    leave: vi.fn<IntakeSelectionPort["leave"]>(),
    region: createRef<HTMLElement>(),
  }) satisfies IntakeSelectionPort;
let port: ReturnType<typeof portOf>;
beforeEach(() => {
  held.copy.mockReset();
  held.copy.mockResolvedValue(undefined);
  held.fails = [];
  port = portOf();
});

function Where() {
  const location = useLocation();
  held.where = `${location.pathname}${location.search}`;
  return null;
}

/** Draws the detail region of i-x of p-web (its project WEB) in the notifications page, given selection. */
const drawn = (selection: IntakeSelectionPort = port) =>
  act(async () =>
    root.render(
      <StoreContext.Provider value={page.tab.app}>
        <SWRConfig value={{ provider: () => new Map() }}>
          <MemoryRouter initialEntries={["/acme/notifications"]}>
            <Where />
            <IntakeContentRoot workspaceSlug="acme" projectId="p-web" intakeIssueId="i-x" selection={selection} />
          </MemoryRouter>
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
/** Embeds i-x in the notifications page, its read answering intake. */
async function embedded(intake: IssueIntake = intakeOf("pending")) {
  await drawn();
  await shown(detailOf("x", { intake, sequence_id: 7 }));
}

/** nerve triages i-x as intake says, then its read again in the triage's turn answers the same. */
async function confirm(intake: IssueIntake) {
  await answer(callTo("POST", TRIAGE), json(200, detailOf("x", { intake, sequence_id: 7 })));
  await answer(callTo("GET", ISSUE), json(200, detailOf("x", { intake, sequence_id: 7 })));
  await settle();
}
const named = (label: string) => [...detailRegion()!.querySelectorAll<HTMLElement>(`[aria-label="${label}"]`)];
/** The wide header's link that opens the work item. */
const openLink = () =>
  [...detailRegion()!.querySelectorAll<HTMLAnchorElement>("a")].find(
    (link) => link.textContent?.trim() === "intake_issue.actions.open"
  );

describe("the intake's detail embedded in the notifications page (R17)", () => {
  it("draws no navigation in its headers", async () => {
    await embedded();
    expect(named("intake_issue.a11y.previous")).toEqual([]);
    expect(named("intake_issue.a11y.next")).toEqual([]);
    expect(named("intake_issue.a11y.list_toggle")).toEqual([]);
  });

  it("stays on a work item an admin declined, the focus on the embed's region (no primary action)", async () => {
    await embedded();
    await click("intake_issue.actions.decline", detailRegion());
    await click("decline", find("dialog", "intake_issue.modals.decline.title"));
    await confirm(intakeOf("declined"));
    expect(port.leave).not.toHaveBeenCalled();
    expect(find("dialog", "intake_issue.modals.decline.title")).toBeUndefined();
    expect(document.activeElement).toBe(detailRegion());
    expect(port.region.current).toBe(detailRegion());
  });

  it("stays on a work item an admin snoozed, the focus on the new header's primary action (accepting)", async () => {
    await embedded();
    await chooseFromMenu("wide", "intake_issue.actions.snooze");
    await click("intake_issue.actions.snooze", find("dialog", "intake_issue.modals.snooze.title"));
    await confirm(intakeOf("snoozed", new Date(2026, 10, 26).toISOString()));
    expect(port.leave).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("intake_issue.actions.accept", detailRegion()));
  });

  it("stays on a work item an admin accepted, once the accept modal closes, the focus on the embed's region", async () => {
    await embedded();
    await click("intake_issue.actions.accept", detailRegion());
    await click("confirm accept", document.querySelector('[aria-label="accept"]'));
    await confirm(intakeOf("accepted"));
    expect(document.querySelector('[aria-label="accept"]')).toBeNull();
    expect(port.leave).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(detailRegion());
    // accepted, it is read-only, and it opens in the browse page
    expect(find("button", "intake_issue.actions.accept", detailRegion())).toBeUndefined();
    expect(openLink()?.getAttribute("href")).toBe(BROWSE);
  });

  it("leaves a work item the caller deleted: the port's leave, for none", async () => {
    await embedded();
    await chooseFromMenu("wide", "intake_issue.actions.delete");
    await click("delete", find("dialog", "intake_issue.modals.delete.title"));
    await answer(callTo("DELETE", "/api/v0/intake-issues/i-x"), noContent());
    await answer(callTo("GET", ISSUE), problem(404, "issue.not_found"));
    await settle();
    expect(port.leave).toHaveBeenCalledExactlyOnceWith("i-x", undefined);
  });
});

describe("opening and copying from the embed (R30)", () => {
  it.each<[string, IssueIntake, string]>([
    ["pending", intakeOf("pending"), "/acme/projects/p-web/intake?currentTab=open&inboxIssueId=i-x"],
    [
      "snoozed",
      intakeOf("snoozed", "2026-12-30T00:00:00.000Z"),
      "/acme/projects/p-web/intake?currentTab=open&inboxIssueId=i-x",
    ],
    ["declined", intakeOf("declined"), "/acme/projects/p-web/intake?currentTab=closed&inboxIssueId=i-x"],
    ["a duplicate", intakeOf("duplicate"), "/acme/projects/p-web/intake?currentTab=closed&inboxIssueId=i-x"],
    ["accepted", intakeOf("accepted"), BROWSE],
  ])(
    "opens a work item %s at its address: the intake page's, selecting it, until accepted",
    async (_, intake, address) => {
      await embedded(intake);
      expect(openLink()?.getAttribute("href")).toBe(address);
      await act(async () => openLink()!.click());
      expect(held.where).toBe(address);
    }
  );

  it("opens a pending one from the narrow header's menu at the intake page's address too", async () => {
    await embedded();
    await chooseFromMenu("narrow", "intake_issue.actions.open");
    expect(held.where).toBe("/acme/projects/p-web/intake?currentTab=open&inboxIssueId=i-x");
  });

  it("copies the browse page's address of a pending one, not the intake page's", async () => {
    await embedded();
    await click("intake_issue.actions.copy", detailRegion());
    await settle();
    expect(held.copy).toHaveBeenCalledExactlyOnceWith(BROWSE);
  });
});

describe("the Close, which is the preview's, over the embed (EmbedClose)", () => {
  const closes = () => find("button", "close", detailRegion());
  it("is not drawn while the embed's read is out, nor beside why it failed", async () => {
    await drawn();
    await act(async () => until(() => page.reads.length === 1, "the embed's read"));
    expect(detailRegion()!.querySelector('[role="status"]')?.textContent).toBe("common.loading");
    expect(closes()).toBeUndefined();
    await act(async () => until(() => held.fails.length === 1, "the region's read"));
    await act(async () => held.fails[0]!(refusal(503, "service.unavailable")));
    await settle();
    expect(find("button", "common.retry", detailRegion())).toBeDefined();
    expect(closes()).toBeUndefined();
  });

  it("is not drawn in the headers, nor where a read again after a triage has failed and they are gone", async () => {
    await embedded();
    expect(closes()).toBeUndefined();
    await click("intake_issue.actions.decline", detailRegion());
    await click("decline", find("dialog", "intake_issue.modals.decline.title"));
    const declined = detailOf("x", { intake: intakeOf("declined"), sequence_id: 7 });
    await answer(callTo("POST", TRIAGE), json(200, declined));
    await answer(callTo("GET", ISSUE), problem(503, "server_busy"));
    await settle();
    expect(find("button", "intake_issue.actions.copy", detailRegion())).toBeUndefined();
    expect(closes()).toBeUndefined();
  });
});
