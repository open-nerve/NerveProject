// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, click, key } from "@/lib/fake-dom";
import { StoreContext } from "@/hooks/store/store-context";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { gate } from "@/lib/auth/fake-browser";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { heldChange } from "@/lib/auth/fake-tab";
import { withheld } from "@/lib/fake-screen-reader";
import { toasts } from "@/lib/fake-toast";
import { attachmentOf, contentAssetOf, contentAssetTab, imageFile } from "@/store/asset/fake-assets";
import { pickerDOM, waitForPickerDOM } from "../fake-image-picker";
import { Attachments } from "./root";
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
let tab: Awaited<ReturnType<typeof fixture>>;
async function fixture() {
  const mountedTab = await pickerDOM(await contentAssetTab());
  const view = mountedTab.app.asset.openContent(mountedTab.hosts.draft);
  return {
    ...mountedTab,
    view,
    resource: mountedTab.app.asset.attachments(view),
    path: `/api/v0/drafts/${mountedTab.draft.id}/attachments`,
  };
}
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await fixture();
});
afterEach(async () => {
  await tab?.dispose();
});
/** Draws the section, whose first read is then out. */
async function mount() {
  await act(async () =>
    tab.renderer.render(
      <StoreContext.Provider value={tab.app}>
        <Attachments view={tab.view} resource={tab.resource} />
      </StoreContext.Provider>
    )
  );
  await act(async () => until(() => tab.nerve.to(tab.path).length === 1, "attachment read"));
}
async function render(next_cursor: string | null = null) {
  await mount();
  tab.nerve
    .to(tab.path)[0]!
    .answer(json(200, { data: [{ ...attachmentOf("file-a"), size: 10_485_760 }], next_cursor }));
  await waitForPickerDOM(() => document.body.textContent?.includes("file-a.txt") ?? false, "attachment rendered");
}
async function open() {
  await click("content_files.remove file-a.txt");
  await waitForPickerDOM(() => !!document.querySelector('[role="dialog"]'), "delete dialog");
}
it("only reads the first page on mount, shows native metadata with neutral controls and no permanent capability links", async () => {
  await render();
  expect(document.body.textContent).toContain("10 MB");
  expect(document.querySelector("button button")).toBeNull();
  expect(document.querySelector("a[href]")).toBeNull();
  expect(document.querySelector("img")).toBeNull();
  expect(tab.nerve.calls).toHaveLength(1);
});
const says = () => document.body.textContent!.includes("content_files.reading");
const names = () => [...document.querySelectorAll("li")].map((row) => /file-\w/.exec(row.textContent!)![0]);
/** What the section says that a read failed by. */
const failure = () => document.querySelector('[role="alert"]')?.textContent;
it("says that a first read has failed, not that there are no files, and shows them once it is asked to read again", async () => {
  await mount();
  expect(says()).toBe(true);
  await act(async () => tab.nerve.to(tab.path)[0]!.answer(problem(503, "server_busy")));
  expect([says(), failure()]).toEqual([false, "errors.server_busy"]);
  expect(document.body.textContent).not.toContain("content_files.empty");
  await click("content_files.refresh");
  await act(async () => until(() => tab.nerve.to(tab.path).length === 2, "the files, asked for again"));
  expect([says(), failure()]).toEqual([true, undefined]);
  await act(async () =>
    tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [attachmentOf("file-a")], next_cursor: null }))
  );
  expect([says(), names(), failure()]).toEqual([false, ["file-a"], undefined]);
});
it("says that it reads the files once the user asks for that, those it has and the focus staying where they are", async () => {
  await render();
  const [row, refresh] = [document.querySelector("li"), button("content_files.refresh")];
  const shown = () => [document.querySelector("li") === row, document.activeElement === refresh, refresh.disabled];
  await act(async () => {
    refresh.focus();
    refresh.click();
    refresh.click();
  });
  await act(async () => until(() => tab.nerve.to(tab.path).length === 2, "the files, read again"));
  expect([...shown(), says()]).toEqual([true, true, false, true]);
  await act(async () =>
    tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [attachmentOf("file-a")], next_cursor: null }))
  );
  expect([...shown(), says()]).toEqual([true, true, false, false]);
  expect(tab.nerve.calls).toHaveLength(2);
});
describe("what the user asks for while the files are read again after a change of them", () => {
  const files = (ids: string[], next_cursor: string | null) => json(200, { data: ids.map(attachmentOf), next_cursor });
  const reads = () => tab.nerve.to(tab.path);
  const cursors = () => reads().map(({ query }) => query.cursor);
  const answer = (at: number, reply: Response) => act(async () => reads()[at]!.answer(reply));
  const sent = (count: number) => act(async () => until(() => reads().length === count, `read ${count}`));
  /** The files are shown, with more of them to be read, and are being read again without the user having asked. */
  async function readingAgain() {
    await render("one");
    await act(async () => void tab.resource.refreshConfirmed());
    await sent(2);
    expect([says(), names()]).toEqual([false, ["file-a"]]);
  }

  it("reads them again after that, once, and says that it reads until then", async () => {
    await readingAgain();
    await click("content_files.refresh");
    await click("content_files.refresh");
    expect([says(), reads().length]).toEqual([true, 2]);
    await answer(1, files(["file-a", "file-b"], null));
    await sent(3);
    expect([says(), names()]).toEqual([true, ["file-a", "file-b"]]);
    await answer(2, files(["file-c"], null));
    expect([says(), names(), cursors()]).toEqual([false, ["file-c"], [undefined, undefined, undefined]]);
  });

  it("reads the next page after that, by the cursor nerve has given then", async () => {
    await readingAgain();
    await act(async () => button("content_files.more").focus());
    await click("content_files.more");
    await click("content_files.more");
    expect([says(), reads().length]).toEqual([true, 2]);
    await answer(1, files(["file-a"], "two"));
    await sent(3);
    expect([says(), names()]).toEqual([true, ["file-a"]]);
    expect(document.activeElement).toBe(button("content_files.more"));
    await answer(2, files(["file-b"], null));
    expect([says(), names(), cursors()]).toEqual([false, ["file-a", "file-b"], [undefined, undefined, "two"]]);
    expect(document.activeElement, "the file that came").toBe(document.querySelectorAll("li")[1]);
  });

  it("does both after that, in the order they were asked for", async () => {
    await readingAgain();
    await click("content_files.refresh");
    await click("content_files.more");
    await answer(1, files(["file-a"], "two"));
    await sent(3);
    await answer(2, files(["file-b"], "three"));
    await sent(4);
    expect([says(), names()]).toEqual([true, ["file-b"]]);
    await answer(3, files(["file-c"], null));
    expect([says(), names(), cursors()]).toEqual([
      false,
      ["file-b", "file-c"],
      [undefined, undefined, undefined, "three"],
    ]);
  });

  it("does it though that failed, which it then says no more", async () => {
    await readingAgain();
    await click("content_files.refresh");
    await answer(1, problem(503, "server_busy"));
    await sent(3);
    await answer(2, files(["file-c"], null));
    expect([says(), names(), failure()]).toEqual([false, ["file-c"], undefined]);
  });

  it.each(["refresh", "more"])(
    "says that what %s asked for has failed, and does it on the next press",
    async (name) => {
      await readingAgain();
      await answer(1, files(["file-a"], "two"));
      await click(`content_files.${name}`);
      await sent(3);
      await answer(2, problem(503, "server_busy"));
      expect([says(), names(), failure()]).toEqual([false, ["file-a"], "errors.server_busy"]);
      await click(`content_files.${name}`);
      await sent(4);
      expect([says(), failure()]).toEqual([true, undefined]);
      await answer(3, files(["file-b"], null));
      expect([says(), names().includes("file-b"), failure()]).toEqual([false, true, undefined]);
    }
  );
});
it("says nothing of it, and stays within reach, as the files are read again after a deletion", async () => {
  await render();
  await open();
  await click("content_files.confirm_delete");
  await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
  tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(noContent());
  await act(async () => until(() => tab.nerve.to(tab.path).length === 2, "the files, read again"));
  // the section's own button, the dialog still before it
  const refresh = [...tab.container.querySelectorAll("button")].find(
    (one) => one.textContent === "content_files.refresh"
  );
  expect([says(), refresh?.disabled]).toEqual([false, false]);
  expect(withheld()).toEqual([]);
  await act(async () => tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [], next_cursor: null })));
  expect([says(), document.body.textContent!.includes("content_files.empty")]).toEqual([false, true]);
});
it("rejected deletion stays open with its row and a focused error; another explicit attempt can succeed", async () => {
  await render();
  await open();
  await click("content_files.confirm_delete");
  await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
  tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(problem(403, "forbidden"));
  await waitForPickerDOM(() => !!document.querySelector('[role="alert"]'), "refusal");
  expect(document.activeElement).toBe(document.querySelector('[role="alert"]'));
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  expect(tab.resource.rows).toHaveLength(1);
  await click("content_files.confirm_delete");
  await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 2, "second explicit delete"));
  tab.nerve.to("/api/v0/assets/file-a")[1]!.answer(noContent());
  await act(async () => until(() => tab.nerve.to(tab.path).length === 2, "refresh"));
  tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [], next_cursor: null }));
  await waitForPickerDOM(() => !document.querySelector('[role="dialog"]'), "closed");
  expect(document.activeElement).toBe(button("content_files.refresh"));
  expect(tab.resource.rows).toEqual([]);
});
it("busy deletion rejects Escape/backdrop and double submit, then refresh failure stays a read-only action", async () => {
  await render();
  await open();
  await act(async () => {
    button("content_files.confirm_delete").click();
    button("content_files.confirm_delete").click();
  });
  await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "one delete"));
  await key("Escape");
  const backdrop = document.querySelector<HTMLElement>('[data-headlessui-state][class*="bg-backdrop"]')!;
  await act(async () => {
    backdrop.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    backdrop.click();
  });
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(noContent());
  await act(async () => until(() => tab.nerve.to(tab.path).length === 2, "refresh"));
  tab.nerve.to(tab.path)[1]!.answer(problem(503, "server_busy"));
  await waitForPickerDOM(() => !document.querySelector('[role="dialog"]'), "confirmed closed");
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("errors.server_busy");
  await click("content_files.refresh");
  await act(async () => until(() => tab.nerve.to(tab.path).length === 3, "read retry"));
  expect(tab.nerve.to("/api/v0/assets/file-a")).toHaveLength(1);
});
it("download starts only on click, shares double clicks and releases its object URL", async () => {
  await render();
  const anchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/assets/file-a")
      call.answer(json(200, { ...contentAssetOf("file-a", tab.view.host, "attachment"), name: "file-a.txt" }));
    else if (call.path.endsWith("/content"))
      call.answer(
        json(200, {
          url: "/assets/storage/local/file-a?grant=private",
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        })
      );
  };
  const download = button("content_files.download file-a.txt");
  const offers = () => [download.disabled, download.getAttribute("aria-disabled"), download.getAttribute("aria-busy")];
  await act(async () => {
    download.click();
    download.click();
  });
  await act(async () => until(() => tab.puts.length === 1, "raw GET"));
  expect(offers(), "it keeps the focus").toEqual([false, "true", "true"]);
  await act(async () => tab.puts[0]!.answer(new Response(new Uint8Array(4))));
  await waitForPickerDOM(() => anchor.mock.calls.length === 1, "download");
  expect(tab.create).toHaveBeenCalledTimes(1);
  expect(tab.revoke).toHaveBeenCalledTimes(1);
  expect(tab.puts).toHaveLength(1);
  expect(offers()).toEqual([false, null, "false"]);
});
it("view retirement closes the dialog and old deletion cannot announce into the next page", async () => {
  await render();
  await open();
  await click("content_files.confirm_delete");
  await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
  await act(async () => {
    tab.view.dispose();
    tab.renderer.render(<button type="button">next</button>);
  });
  const next = button("next");
  await act(async () => next.focus());
  tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(noContent());
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(document.activeElement).toBe(next);
  expect(tab.nerve.to(tab.path)).toHaveLength(1);
});
/** Whether the browser would ask before the tab is closed. */
const asks = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
it("has the browser ask before the tab is closed while a file is on its way, and not once nerve has it", async () => {
  await render();
  tab.nerve.respond = (call) => {
    if (call.path.endsWith("/complete"))
      call.answer(json(200, { ...tab.assets.get("asset-1"), state: "uploaded", is_bound: true }));
    else if (call.path !== tab.path) tab.answer(call);
  };
  await tab.select();
  expect(asks(), "for one that is only chosen").toBe(false);
  await click("content_files.upload");
  await act(async () => until(() => tab.puts.length === 1, "the transfer"));
  expect(asks()).toBe(true);
  await act(async () => tab.puts[0]!.answer(new Response(null, { status: 204 })));
  await act(async () => until(() => tab.nerve.to(tab.path).length === 2, "the files, read again"));
  expect(asks()).toBe(false);
});
describe("a file on its way as the user signs out, which waits for it", () => {
  /** The user signs out: what the page says of it is gone with the page, once nerve has answered. */
  async function signingOut() {
    toasts.length = 0;
    const ready = heldChange<boolean>();
    const signedOut = tab.app.user.signOut(() => ready.sent);
    return async () => {
      ready.answer(false);
      await signedOut;
    };
  }
  async function uploading() {
    await render();
    tab.nerve.respond = (call) => {
      if (call.path !== tab.path) tab.answer(call);
    };
    await tab.select([imageFile("plan.png")]);
    await click("content_files.upload");
    await act(async () => until(() => tab.puts.length === 1, "the transfer"));
  }
  async function deleting() {
    await render();
    await open();
    await click("content_files.confirm_delete");
    await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
    return (reply: Response) => act(async () => tab.nerve.to("/api/v0/assets/file-a")[0]!.answer(reply));
  }

  it("is told of in a toast when it does not come, and why", async () => {
    await uploading();
    await signingOut();
    await act(async () => tab.puts[0]!.answer(new Response(null, { status: 500 })));
    await waitForPickerDOM(() => toasts.length > 0, "the toast");
    expect(toasts).toEqual([
      { type: "error", title: "content_files.input.not_saved.upload plan.png", message: "content_files.errors.http" },
    ]);
  });
  it("is told of in a toast when it is not deleted, and why", async () => {
    const answer = await deleting();
    await signingOut();
    await answer(problem(403, "forbidden"));
    await waitForPickerDOM(() => toasts.length > 0, "the toast");
    expect(toasts).toEqual([
      { type: "error", title: "content_files.input.not_saved.removal file-a.txt", message: "errors.forbidden" },
    ]);
  });
  it("is not told of once another account has signed in in another tab: that page is not his", async () => {
    await render();
    await open();
    const answered = gate();
    vi.spyOn(tab.resource, "remove").mockImplementation(async () => {
      await answered.promise;
      throw new SessionChangedError();
    });
    await click("content_files.confirm_delete");
    await signingOut();
    await act(async () => {
      answered.open();
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(toasts).toEqual([]);
  });
  it("is told of by the page alone when he stays", async () => {
    await uploading();
    const stay = await signingOut();
    await stay();
    await act(async () => tab.puts[0]!.answer(new Response(null, { status: 500 })));
    await waitForPickerDOM(() => !!failure(), "the page's words");
    expect([failure(), toasts]).toEqual(["content_files.errors.http", []]);
  });
});
it("an ordinary attachment upload confirms once and a failed list refresh can only be reread", async () => {
  await render();
  tab.nerve.respond = (call) => {
    if (call.path.endsWith("/complete"))
      call.answer(
        json(200, { ...tab.assets.get("asset-1"), state: "uploaded", is_bound: true, width: null, height: null })
      );
    else if (call.path === tab.path) call.answer(problem(503, "server_busy"));
    else tab.answer(call);
  };
  await tab.select();
  await click("content_files.upload");
  await act(async () => until(() => tab.puts.length === 1, "original transfer"));
  await act(async () => tab.puts[0]!.answer(new Response(null, { status: 204 })));
  await waitForPickerDOM(
    () => tab.nerve.to(tab.path).length === 2 && !!document.querySelector('[role="alert"]'),
    "read refusal"
  );
  expect(button("content_files.upload").disabled).toBe(true);
  expect(tab.nerve.calls.filter((call) => call.path.endsWith("/complete"))).toHaveLength(1);
  tab.nerve.respond = (call) => {
    if (call.path === tab.path) call.answer(json(200, { data: [attachmentOf("asset-1")], next_cursor: null }));
  };
  await click("content_files.refresh");
  await waitForPickerDOM(() => document.body.textContent?.includes("asset-1.txt") ?? false, "fresh list");
  expect(tab.puts).toHaveLength(1);
  expect(tab.nerve.calls.filter((call) => call.method === "POST")).toHaveLength(2);
});
it("an unknown deletion forces read-only verification before a second explicit attempt", async () => {
  await render();
  await open();
  await click("content_files.confirm_delete");
  await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 1, "delete"));
  tab.nerve.to("/api/v0/assets/file-a")[0]!.fail();
  await waitForPickerDOM(() => !!document.querySelector('[role="alert"]'), "unknown");
  expect(button("content_files.confirm_delete").disabled).toBe(true);
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("content_files.unknown_delete");
  await click("content_files.verify");
  await act(async () => until(() => tab.nerve.to(tab.path).length === 2, "verify list"));
  expect(button("content_files.verify").getAttribute("aria-disabled")).toBe("true");
  tab.nerve.to(tab.path)[1]!.answer(json(200, { data: [], next_cursor: null }));
  await act(async () => until(() => tab.nerve.to("/api/v0/assets/file-a").length === 2, "verify ID"));
  tab.nerve.to("/api/v0/assets/file-a")[1]!.answer(json(200, contentAssetOf("file-a", tab.view.host, "attachment")));
  await waitForPickerDOM(() => !button("content_files.confirm_delete").disabled, "explicit choice enabled");
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  expect(tab.nerve.to("/api/v0/assets/file-a").map((call) => call.method)).toEqual(["DELETE", "GET"]);
});
