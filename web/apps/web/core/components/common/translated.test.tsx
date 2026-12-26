/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Translated } from "./translated";

// A sentence whose placeholders are nodes (M3 closeout): the stand-in for @nerve/i18n fills a key's placeholders as
// ICU does, from two sentences that order them differently and one that words a number by its plural.

type Params = Record<string, string | number>;
const sentences: Record<string, (params: Params) => string> = {
  remove: ({ name, workspace }) => `Remove ${name} from ${workspace}?`,
  reversed: ({ name, workspace }) => `从 ${workspace} 移出 ${name}？`,
  counted: ({ name, count }) => `Remove ${name} and ${count === 1 ? "1 label" : `${count} labels`}?`,
};
vi.mock("@nerve/i18n", () => ({
  useTranslation: () => ({ t: (key: string, params: Params) => sentences[key]!(params) }),
}));

const values = { name: <b>Bob</b>, workspace: <i>Acme</i> };

describe("Translated", () => {
  it("puts each placeholder's node where the sentence has it", () => {
    expect(renderToStaticMarkup(<Translated i18nKey="remove" values={values} />)).toBe(
      "Remove <b>Bob</b> from <i>Acme</i>?"
    );
  });

  it("follows the order of the page's language", () => {
    expect(renderToStaticMarkup(<Translated i18nKey="reversed" values={values} />)).toBe(
      "从 <i>Acme</i> 移出 <b>Bob</b>？"
    );
  });

  it.each([
    [1, "Remove <b>Bob</b> and 1 label?"],
    [2, "Remove <b>Bob</b> and 2 labels?"],
  ])("gives the sentence %i as the number it is, which chooses the plural", (count, text) => {
    expect(renderToStaticMarkup(<Translated i18nKey="counted" values={{ name: <b>Bob</b>, count }} />)).toBe(text);
  });
});
