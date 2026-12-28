// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { TextRoom } from "./text-room";

// That what is under it does not move as the editor comes is the browser's to say (I2's story of the editor's loading).
const lines = () =>
  [...host.querySelectorAll(".ProseMirror > *")].map(({ localName, textContent }) => [localName, textContent]);

it.each([
  { of: "no text", html: undefined, drawn: [["p", "\u00a0"]] },
  { of: "an empty text", html: "<p></p>", drawn: [["p", "\u00a0"]] },
  {
    of: "a text of many blocks, each once",
    html:
      "<h2>Heading</h2><p>It&#39;s <strong>here</strong></p><ul><li><p>one</p><ul><li><p>two</p></li></ul></li><li>three</li></ul>" +
      "<pre><code>a\nb</code></pre><blockquote><p>said</p></blockquote>",
    drawn: [
      ["h2", "Heading"],
      ["p", "It's here"],
      ["p", "one"],
      ["p", "two"],
      ["p", "three"],
      ["pre", "a\nb"],
      ["p", "said"],
    ],
  },
])("keeps the room of $of, unseen and unread", async ({ html, drawn }) => {
  await draw(<TextRoom html={html} />);
  expect(lines()).toEqual(drawn);
  const room = host.firstElementChild!;
  expect([room.getAttribute("aria-hidden"), room.classList.contains("invisible")]).toEqual(["true", true]);
});

it("runs and loads nothing of the text", async () => {
  const html = '<p>text<img src="/x.png" onerror="window.ran = true"></p><script>window.ran = true</script>';
  await draw(<TextRoom html={html} />);
  expect(lines()).toEqual([["p", "text"]]);
  expect(host.querySelector("img, script")).toBeNull();
  expect("ran" in window).toBe(false);
});
