// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import FakeRenderIfVisible from "./fake-render-if-visible";
import RenderIfVisible from "./render-if-visible-HOC";

vi.unmock("./render-if-visible-HOC");

/** What the browser says of what is watched: whether it is in view. */
let says: (inView: boolean) => Promise<void>;
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        says = (inView) => act(async () => callback([{ isIntersecting: inView }]));
      }
      observe() {}
      unobserve() {}
    }
  );
});

const row = { as: "tr", classNames: "row", children: <td>Ada</td> } as const;

it("holds the place of what is out of view, and gives it back once it has been and gone", async () => {
  await draw(<RenderIfVisible {...row} defaultHeight="44px" placeholderChildren={<td>…</td>} />);
  expect([host.querySelector<HTMLElement>("tr.row")?.style.height, host.textContent]).toEqual(["44px", "…"]);
  await says(true);
  expect(host.textContent).toBe("Ada");
  await says(false);
  expect(host.textContent).toBe("…");
});

it("draws what is in view as its stand-in in the other tests does", async () => {
  await draw(<RenderIfVisible {...row} shouldRecordHeights={false} />);
  await says(true);
  const real = host.innerHTML;
  await draw(null);
  await draw(<FakeRenderIfVisible {...row} />);
  expect([real, host.innerHTML]).toEqual(['<tr class="row"><td>Ada</td></tr>', '<tr class="row"><td>Ada</td></tr>']);
});

it("keeps, in sight and out, what is drawn either way: the same element, which so keeps the focus", async () => {
  await draw(
    <RenderIfVisible>
      {(isInSight) => (
        <>
          <a href="/ada">{isInSight ? "Ada" : "…"}</a>
          {isInSight && <b>drawn</b>}
        </>
      )}
    </RenderIfVisible>
  );
  const link = host.querySelector("a")!;
  link.focus();
  const shown = [];
  for (const inView of [true, false]) {
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    await says(inView);
    shown.push([host.textContent, host.querySelector("a") === link, document.activeElement === link]);
  }
  expect(shown).toEqual([
    ["Adadrawn", true, true],
    ["…", true, true],
  ]);
});
