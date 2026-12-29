// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The title and the description while an input method spells in them ("ni hao", to become "你好"): the spelling is not
// saved, however long its user looks for the characters, but what it ends in is, a debounce after that; and whatever
// ends the body meanwhile saves what is seen in it, the spelling too. The page, the details, the fields and the stores
// are real (fake-leaving.tsx); the browser's composition events are dispatched around the text that it puts in the
// field, which has the focus.
import { click, settle } from "@/lib/fake-dom";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { at, closeTab, closings, leavingTab, open, peeked, question, reloadAsks, ways } from "./fake-leaving";
import type { LeavingTab } from "./fake-leaving";
vi.mock("@/layouts/wrappers/authentication-wrapper", () => ({
  AuthenticationWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/layouts/auth-layout/workspace-wrapper", () => ({
  WorkspaceAuthWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/workspace/content-wrapper", () => ({
  WorkspaceContentWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/modals/global", () => ({ GlobalModals: () => null }));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("@/components/intake/content/issue-properties", () => ({ IntakeIssueContentProperties: () => null }));
vi.mock("@/components/intake/content/widgets", () => ({ IntakeWidgets: () => null }));

let tab: LeavingTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await leavingTab();
});
afterEach(async () => {
  await closeTab();
});

const KINDS = ["title", "description"] as const;
type Kind = (typeof KINDS)[number];
const HOSTS = ["detail", "peek", "intake"] as const;
const everywhere = HOSTS.flatMap((host) => KINDS.map((kind) => [host, kind] as const));
/** Each field, what writes at its caret and what it shows. */
const fields = {
  title: {
    element: () => tab.titleField(),
    write: (text: string) => tab.typeTitle(tab.titleField()!.value + text),
    erase: (count: number) => tab.typeTitle(tab.titleField()!.value.slice(0, -count)),
    shown: () => tab.titleField()!.value,
  },
  description: {
    element: () => tab.editor(),
    write: (text: string) => tab.typeBody(text),
    erase: (count: number) => tab.eraseBody(count),
    shown: () => tab.editor()!.textContent,
  },
};
const compose = (kind: Kind, event: "compositionstart" | "compositionend") =>
  act(async () => {
    const field = fields[kind].element()!;
    field.focus();
    field.dispatchEvent(new CompositionEvent(event, { bubbles: true }));
  });
const SPELT = "ni hao";
/** An input method starts in the field and spells, which its user then thinks about. */
async function spell(kind: Kind) {
  await compose(kind, "compositionstart");
  await fields[kind].write("ni");
  await fields[kind].write(" hao");
  expect(fields[kind].shown()).toContain(SPELT);
}
/** The browser tells that the page goes out of sight, by either of its events. */
function pageHidden(event: "visibilitychange" | "pagehide") {
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  (event === "pagehide" ? window : document).dispatchEvent(new Event(event));
  visibility.mockRestore();
}
/** Every save of a title or a description so far, by what it saved. */
const saved = () =>
  tab.patches().map(({ body }) => {
    const { name, description_html } = body as { name?: string; description_html?: string };
    return name ?? description_html;
  });
/** Whether the header says Saving. */
const saving = () => [...document.querySelectorAll("span")].some((span) => span.textContent === "saving");

// The browsers do not agree on which comes first, the end of the composition or the text it ends in.
describe.each(["the text", "the end"] as const)("a composition whose browser tells of %s first", (first) => {
  it.each(everywhere)(
    "%s, %s: is not saved as it is spelled, but what it ends in is, a debounce later",
    async (host, kind) => {
      const { write, erase, shown } = fields[kind];
      await open(host);
      await spell(kind);
      await settle(9900);
      expect(saved(), "saved while the user thinks").toEqual([]);
      expect([saving(), reloadAsks()], "it is known to be unsaved").toEqual([true, true]);
      if (first === "the end") await compose(kind, "compositionend");
      await erase(SPELT.length);
      await write("你好");
      if (first === "the text") await compose(kind, "compositionend");
      await settle(1400);
      expect(saved(), "the debounce counts from the end").toEqual([]);
      await settle(100);
      await settle(400);
      expect(saved()).toEqual([expect.stringContaining("你好")]);
      expect(saved()[0]).not.toContain(SPELT);
      expect([shown()?.includes("你好"), saving(), reloadAsks()]).toEqual([true, false, false]);
    }
  );
});

// Some keyboards compose whatever is typed until the word ends (Android's): only the last word waits for its end.
it.each(
  everywhere.flatMap(([host, kind]) => [[host, kind, "picked", "你好"] as const, [host, kind, "given up", ""] as const])
)(
  "%s, %s: spelled for however long, only what stood before it is saved, once, and then what it is %s",
  async (host, kind, _how, picked) => {
    const { write, erase } = fields[kind];
    await open(host);
    await write("Mine ");
    await compose(kind, "compositionstart");
    await write("ni");
    await settle(9900);
    // each letter starts the ten seconds anew
    await write(" hao");
    await settle(9900);
    expect(saved(), "saved while the user thinks").toEqual([]);
    await settle(100);
    await settle(400);
    expect(saved()).toEqual([expect.stringContaining("Mine")]);
    expect(saved()[0]).not.toContain("ni");
    expect([saving(), reloadAsks()], "it is known to be unsaved").toEqual([true, true]);
    await settle(30_000);
    expect(saved(), "saved once").toHaveLength(1);

    await erase(SPELT.length);
    if (picked) await write(picked);
    await compose(kind, "compositionend");
    await settle(1400);
    expect(saved(), "the debounce counts from the end").toHaveLength(1);
    await settle(100);
    await settle(400);
    // Given up, a description is again as it was saved; a title keeps the space that was typed after the word.
    if (picked) expect(saved()[1]).toContain(`Mine ${picked}`);
    for (const save of saved()) expect(save).not.toContain("ni");
    expect([saving(), reloadAsks()]).toEqual([false, false]);
  }
);

it.each(KINDS)("%s: given up, the spelling is never saved, but what was typed before it is", async (kind) => {
  const { write, erase } = fields[kind];
  await open("detail");
  await write("Mine ");
  await settle(1000);
  await spell(kind);
  await settle(9000);
  await erase(SPELT.length);
  await compose(kind, "compositionend");
  await settle(1400);
  expect(saved()).toEqual([]);
  await settle(100);
  await settle(400);
  expect(saved()).toEqual([expect.stringContaining("Mine")]);
  expect(saved()[0]).not.toContain(SPELT);

  // with nothing typed before it, nothing is left to save
  await spell(kind);
  await erase(SPELT.length);
  await compose(kind, "compositionend");
  expect([saving(), reloadAsks()]).toEqual([false, false]);
  await settle(3000);
  expect(saved()).toHaveLength(1);
});

it.each(KINDS)("%s: ended as it was spelled, as by the Enter that keeps the letters, it is saved so", async (kind) => {
  await open("detail");
  await spell(kind);
  await settle(5000);
  await compose(kind, "compositionend");
  await settle(1400);
  expect(saved(), "the debounce counts from the end").toEqual([]);
  await settle(100);
  expect(saved()).toEqual([expect.stringContaining(SPELT)]);
});

describe("what is seen is saved at once, spelled halfway though it be, and nothing is asked", () => {
  it.each(everywhere.flatMap(([host, kind]) => ways.map(([how, leave, to]) => [host, kind, how, leave, to] as const)))(
    "as the user leaves the page of the %s, spelling in its %s, by %s",
    async (host, kind, _how, leave, to) => {
      await open(host);
      await spell(kind);
      await settle(5000);
      await leave();
      expect([question(), at()]).toEqual([undefined, to]);
      expect(saved()).toEqual([expect.stringContaining(SPELT)]);
    }
  );

  it.each(
    KINDS.flatMap((kind) =>
      (["a press outside", "the close button"] as const).map((how) => [kind, how, closings[how]] as const)
    )
  )("as the peek closes, its %s spelled in, by %s", async (kind, _how, close) => {
    await open("peek");
    await spell(kind);
    await close();
    expect([question(), peeked()]).toEqual([undefined, false]);
    expect(saved()).toEqual([expect.stringContaining(SPELT)]);
  });

  it.each(KINDS)("as the peek turns to another work item, its %s spelled in", async (kind) => {
    await open("peek");
    await spell(kind);
    await click("another");
    await settle(400);
    expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("another");
    expect(saved()).toEqual([expect.stringContaining(SPELT)]);
  });
});

// A phone may end a page that is hidden without a word, and nothing is asked there.
describe.each(["visibilitychange", "pagehide"] as const)("as the page goes out of sight (%s)", (event) => {
  const hide = () => act(async () => pageHidden(event));
  it.each(everywhere)("%s, %s: what the user typed is saved at once, and only then", async (host, kind) => {
    await open(host);
    await fields[kind].write("Mine");
    await hide();
    expect(saved()).toEqual([expect.stringContaining("Mine")]);
    await settle(400);
    expect([saving(), reloadAsks()]).toEqual([false, false]);
    await hide();
    await settle(10_000);
    expect(saved(), "saved once").toHaveLength(1);
  });

  it.each(everywhere)(
    "%s, %s: what was there before the spelling is saved, the spelling is not, and what it ends in is later",
    async (host, kind) => {
      const { write, erase, shown } = fields[kind];
      await open(host);
      await write("Mine ");
      await spell(kind);
      await hide();
      expect(saved()).toEqual([expect.stringContaining("Mine")]);
      expect(saved()[0]).not.toContain("ni");
      await settle(400);
      expect([shown()?.includes(SPELT), saving(), reloadAsks()], "it goes on").toEqual([true, true, true]);
      await hide();
      expect(saved(), "saved once").toHaveLength(1);

      await erase(SPELT.length);
      await write("你好");
      await compose(kind, "compositionend");
      await hide();
      await settle(400);
      expect(saved()).toEqual([expect.anything(), expect.stringContaining("Mine 你好")]);
      expect([saving(), reloadAsks()]).toEqual([false, false]);
    }
  );

  it.each(KINDS)("%s: spelling with nothing typed before it saves nothing", async (kind) => {
    await open("detail");
    await spell(kind);
    await hide();
    expect(saved()).toEqual([]);
  });

  // It may be a word that a phone's keyboard composes until the next, and the page may not be shown again.
  it.each(KINDS)("%s: a spelling that has stood for ten seconds is saved as it is seen", async (kind) => {
    await open("detail");
    await spell(kind);
    await settle(10_000);
    expect(saved()).toEqual([]);
    await hide();
    expect(saved()).toEqual([expect.stringContaining(SPELT)]);
  });
});

// Nobody chooses characters in a page out of sight, and it may end there without a word: ten seconds are enough, before
// it goes, after, or both together. In sight, however long the user thinks, the spelling is not saved.
describe("a page that stays out of sight", () => {
  /** The page goes out of sight, or comes back, and is so until told otherwise. */
  const turn = (state: "hidden" | "visible") =>
    act(async () => {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
      document.dispatchEvent(new Event("visibilitychange"));
    });

  it.each(everywhere)(
    "%s, %s: a spelling is saved once it has stood for ten seconds, three in sight",
    async (host, kind) => {
      await open(host);
      await fields[kind].write("Mine ");
      await spell(kind);
      await settle(3000);
      await turn("hidden");
      await settle(6900);
      expect(saved(), "what stood before it").toEqual([expect.stringContaining("Mine")]);
      expect(saved()[0]).not.toContain("ni");
      await settle(100);
      await settle(400);
      expect(saved()).toEqual([expect.anything(), expect.stringContaining(`Mine ${SPELT}`)]);
      expect([saving(), reloadAsks()]).toEqual([false, false]);
      await settle(60_000);
      expect(saved(), "saved once").toHaveLength(2);
    }
  );

  it.each(KINDS)("%s: a spelling that stood for ten seconds in sight is saved as the page goes", async (kind) => {
    await open("detail");
    await spell(kind);
    await settle(12_000);
    expect(saved()).toEqual([]);
    await turn("hidden");
    expect(saved()).toEqual([expect.stringContaining(SPELT)]);
    await settle(60_000);
    expect(saved(), "saved once").toHaveLength(1);
  });

  it.each(KINDS)("%s: back in sight before the ten seconds are over, a spelling is left to its user", async (kind) => {
    await open("detail");
    await spell(kind);
    await settle(3000);
    await turn("hidden");
    await settle(3000);
    await turn("visible");
    await settle(60_000);
    expect(saved()).toEqual([]);
  });

  it.each(KINDS)("%s: one spelled on once back in sight waits anew, there and out of sight again", async (kind) => {
    const { write, erase } = fields[kind];
    await open("detail");
    await write("Mine ");
    await spell(kind);
    await turn("hidden");
    await settle(10_000);
    await settle(400);
    expect(saved()).toHaveLength(2);

    await turn("visible");
    await write(" ma");
    await settle(9000);
    await turn("hidden");
    // neither the longer spelling nor, over the one that nerve has, what stood before both
    expect(saved()).toHaveLength(2);
    await settle(1000);
    await settle(400);
    expect(saved().slice(2)).toEqual([expect.stringContaining(`Mine ${SPELT} ma`)]);

    await turn("visible");
    await write(" ni");
    await settle(60_000);
    expect(saved(), "in sight").toHaveLength(3);
    await erase(`${SPELT} ma ni`.length);
    await write("你好吗你");
    await compose(kind, "compositionend");
    await settle(1500);
    await settle(400);
    expect(saved().slice(3)).toEqual([expect.stringContaining("Mine 你好吗你")]);
    expect([saving(), reloadAsks()]).toEqual([false, false]);
  });

  it.each(KINDS)("%s: given up once back in sight, a spelling that was saved is taken out again", async (kind) => {
    await open("detail");
    await fields[kind].write("Mine ");
    await spell(kind);
    await turn("hidden");
    await settle(10_000);
    await settle(400);
    await turn("visible");
    await fields[kind].erase(SPELT.length);
    await compose(kind, "compositionend");
    await settle(1500);
    await settle(400);
    expect(saved()).toHaveLength(3);
    expect(saved()[2]).toContain("Mine");
    expect(saved()[2]).not.toContain("ni");
  });
});

// A browser may tell of no end as the user goes to another field, or the field itself goes.
it.each(KINDS.flatMap((kind) => [5000, 15_000].map((spelled) => [kind, spelled] as const)))(
  "%s: a spelling whose field loses the focus after %i ms is saved, though no end of it was told",
  async (kind, spelled) => {
    await open("detail");
    await spell(kind);
    await settle(spelled);
    expect(saved()).toEqual([]);
    await act(async () => fields[kind].element()!.blur());
    await settle(10_000);
    expect(saved()).toEqual([expect.stringContaining(SPELT)]);
  }
);
it.each(KINDS)("%s: spelled in as the work item was archived, it is saved once that is restored", async (kind) => {
  await open("detail");
  await spell(kind);
  const archived = (archived_at: string | null, updated_at: string) =>
    act(async () =>
      tab.app.issue.issues.acceptRead({ ...tab.canonical(), archived_at, updated_at }, tab.app.issue.captureRead())
    );
  await archived("2026-12-20T00:00:00Z", "2026-12-20T00:00:00Z");
  expect(fields[kind].element(), "read-only").toBeNull();
  await settle(5000);
  expect(saved()).toEqual([]);
  await archived(null, "2026-12-20T00:01:00Z");
  expect(saving()).toBe(true);
  await settle(10_000);
  await settle(400);
  expect(saved()).toEqual([expect.stringContaining(SPELT)]);
});
