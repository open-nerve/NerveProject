// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { SWRConfig, type Cache } from "swr";
import { beforeEach, expect, it, vi } from "vitest";
import { heldChange } from "@/lib/auth/fake-tab";
import { all, button, click, draw, find, host } from "@/lib/fake-dom";
import { refusal } from "@/lib/fake-refusal";
import { DescriptionVersionsRoot } from "./root";
vi.mock("./dropdown", () => ({
  DescriptionVersionsDropdown: ({
    onVersionClick,
    versions,
  }: {
    onVersionClick: (id: string) => void;
    versions: { id: string }[];
  }) => (
    <>
      {versions.map((row) => (
        <button key={row.id} data-version={row.id} onClick={() => onVersionClick(row.id)}>
          {row.id}
        </button>
      ))}
    </>
  ),
}));
vi.mock("./modal", () => ({
  DescriptionVersionsModal: ({
    activeVersionDescription,
    activeVersionDetails,
    handleClose,
    handleNavigation,
    error,
    retry,
  }: {
    activeVersionDescription?: string;
    activeVersionDetails?: { id: string };
    handleClose: () => void;
    handleNavigation: (direction: "prev" | "next") => void;
    error?: unknown;
    retry: () => Promise<unknown>;
  }) => (
    <div role="dialog">
      <span data-active>{activeVersionDetails?.id}</span>
      <span data-html>{activeVersionDescription}</span>
      <button data-close onClick={handleClose}>
        close
      </button>
      <button data-next onClick={() => handleNavigation("next")}>
        next
      </button>
      {error ? (
        <div role="alert">
          <button data-retry onClick={() => void retry().catch(() => {})}>
            retry
          </button>
        </div>
      ) : null}
    </div>
  ),
}));
const reads: { version: string; resolve: (html: string) => void; reject: (e: unknown) => void }[] = [];
const readDescription = (version: string) =>
  new Promise<string>((resolve, reject) => reads.push({ version, resolve, reject }));
const versions = ["a", "b"].map((id) => ({ id, ownerId: "actor", lastSavedAt: "2026-10-30T00:00:00Z" }));
let cache: Cache<string>;
beforeEach(() => {
  reads.length = 0;
  cache = new Map();
});
function render(
  scopeKey = "one",
  loadMore?: () => Promise<unknown>,
  list: { listError?: unknown; retryList?: () => Promise<unknown> } = {}
) {
  return draw(
    <SWRConfig value={{ provider: () => cache }}>
      <DescriptionVersionsRoot
        workspaceSlug="ws"
        projectId="A"
        scopeKey={scopeKey}
        versions={versions}
        entityInformation={{
          id: "x",
          createdAt: new Date(),
          createdByDisplayName: "actor",
          isRestoreDisabled: false,
        }}
        retryList={async () => {}}
        {...list}
        loadMore={loadMore}
        readDescription={readDescription}
        handleRestore={async () => {}}
      />
    </SWRConfig>
  );
}
it("historyRefusalStaysOpenAndLateReadCannotReplaceSelection: a late old description never covers the newer choice", async () => {
  await render();
  await click(host.querySelector<HTMLButtonElement>('[data-version="a"]'));
  await click(host.querySelector<HTMLButtonElement>("[data-next]"));
  expect(reads.map((row) => row.version)).toEqual(["a", "b"]);
  await act(async () => reads[1]!.resolve("new selection"));
  expect(host.querySelector("[data-active]")?.textContent).toBe("b");
  expect(host.querySelector("[data-html]")?.textContent).toBe("new selection");
  await act(async () => reads[0]!.resolve("late old HTML"));
  expect(host.querySelector("[data-html]")?.textContent).toBe("new selection");
});
it("goes to the versions' menu from the button of their next page once it is in, and stays on it where it is not", async () => {
  const pages = [heldChange<void>(), heldChange<void>()];
  let asked = 0;
  await render("one", () => pages[asked++]!.sent);
  const more = button("common.load_more");
  await act(async () => more.focus());
  await click(more);
  await click(more);
  expect([asked, more.disabled, more.ariaDisabled]).toEqual([1, false, "true"]);
  await act(async () => pages[0]!.refuse(refusal(503, "server_busy")));
  expect([host.querySelector('[role="alert"]')?.textContent, document.activeElement]).toEqual([
    "errors.server_busy common.retry",
    more,
  ]);
  await click(more);
  await act(async () => pages[1]!.answer());
  expect(document.activeElement).toBe(host.querySelector('[data-version="a"]'));
});
it("reads the list again by the retry beside why its next page could not be read, which stays until it is, then gives the focus to the menu", async () => {
  const [next, again] = [heldChange<void>(), heldChange<void>()];
  await render("one", () => next.sent, { retryList: () => again.sent });
  await click("common.load_more");
  await act(async () => next.refuse(refusal(503, "server_busy")));
  const retry = button("common.retry");
  await click(retry);
  expect([all("alert").length, document.activeElement]).toEqual([1, retry]);
  await act(async () => again.answer());
  expect([all("alert"), document.activeElement]).toEqual([[], host.querySelector('[data-version="a"]')]);
});
it("says why nerve refused the list, without a retry", async () => {
  await render("one", undefined, { listError: refusal(403, "forbidden") });
  expect([all("alert").map(({ textContent }) => textContent), find("button", "common.retry")]).toEqual([
    ["errors.forbidden "],
    undefined,
  ]);
});
it("close clears selection immediately and an old close timer cannot clear a reopened version", async () => {
  await render();
  await click(host.querySelector<HTMLButtonElement>('[data-version="a"]'));
  await click(host.querySelector<HTMLButtonElement>("[data-close]"));
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  await click(host.querySelector<HTMLButtonElement>('[data-version="b"]'));
  await act(async () => reads[1]!.resolve("reopened"));
  await act(async () => reads[0]!.resolve("closed"));
  expect(host.querySelector("[data-active]")?.textContent).toBe("b");
  expect(host.querySelector("[data-html]")?.textContent).toBe("reopened");
});
it("permission identity change closes the modal and cannot reuse its late answer", async () => {
  await render();
  await click(host.querySelector<HTMLButtonElement>('[data-version="a"]'));
  await render("after-ABA");
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  await click(host.querySelector<HTMLButtonElement>('[data-version="a"]'));
  expect(reads).toHaveLength(2);
  await act(async () => reads[0]!.resolve("old permission"));
  expect(host.querySelector("[data-html]")?.textContent).toBe("");
  await act(async () => reads[1]!.resolve("current permission"));
  expect(host.querySelector("[data-html]")?.textContent).toBe("current permission");
});
it("a refused description can be retried without restoring or closing", async () => {
  await render();
  await click(host.querySelector<HTMLButtonElement>('[data-version="a"]'));
  await act(async () => reads[0]!.reject(new Error("unavailable")));
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  await click(host.querySelector<HTMLButtonElement>("[data-retry]"));
  expect(reads).toHaveLength(2);
  await act(async () => reads[1]!.resolve(""));
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.querySelector('[role="dialog"]')).not.toBeNull();
});

vi.mock("@/hooks/store/use-workspace", () => ({
  useWorkspace: () => ({ getWorkspaceBySlug: () => ({ id: "id-ws" }) }),
}));
