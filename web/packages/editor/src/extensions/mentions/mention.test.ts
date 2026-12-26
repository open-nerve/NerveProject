/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
import { ADA, createEditor, destroyEditors, selectBars } from "../../editor-test-fixture";

const mention = `<mention-component id="m1" entity_identifier="${ADA.id}" entity_name="user_mention"></mention-component>`;

afterEach(destroyEditors);

it.each([
  { content: "<p>hi @|, all</p>", left: "hi , all" },
  { content: "<p>hi @|<strong>all</strong></p>", left: "hi all" },
  { content: "<p>@|@ hi</p>", left: "@Ada hi" },
  { content: "<p>hi @|</p><p>all</p>", left: "hi \n\nall" },
  { content: "<p>hi @|, all|</p>", left: "hi @Ada" },
])("takes out a mention, or what is selected behind it, with one Backspace: $content", async ({ content, left }) => {
  const editor = await createEditor({ content: content.replaceAll("@", mention) });
  selectBars(editor);
  const before = editor.getText();
  const { dom } = editor.view;
  dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", keyCode: 8, bubbles: true, cancelable: true }));
  expect(editor.getText()).toBe(left);

  editor.commands.undo();
  expect(editor.getText()).toBe(before);
});
