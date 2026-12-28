/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";

/** How far a point is from a range, none within it. */
const distance = (point: number, from: number, to: number) => Math.max(from - point, point - to, 0);

/**
 * A click beside a table, in the frame that is as wide as the page, puts the caret in the row that it is in: at the end of
 * its last cell, or at the start of its first. The browser would go on to the next text below.
 */
export const ClickBesidePlugin = () =>
  new Plugin({
    key: new PluginKey("clickBesideTable"),
    props: {
      handleClick(view, _pos, { target, clientX, clientY }) {
        const table = (target as Element).matches(".table-wrapper") && (target as Element).querySelector("table");
        if (!view.editable || !table) return false;
        // a merged cell is in other rows, too, than the one that has it
        const beside = Array.from(table.rows, ({ cells }) => Array.from(cells))
          .flat()
          .map((cell) => ({ cell, rect: cell.getBoundingClientRect() }))
          .filter(({ rect }) => !distance(clientY, rect.top, rect.bottom))
          .map(({ cell, rect }) => ({
            cell,
            isBefore: rect.right < clientX,
            away: distance(clientX, rect.left, rect.right),
          }))
          .toSorted((one, other) => one.away - other.away)[0];
        if (!beside) return false;
        const { cell, isBefore } = beside;
        const { doc, tr } = view.state;
        const $start = doc.resolve(view.posAtDOM(cell, 0));
        const $edge = isBefore ? doc.resolve($start.end()) : $start;
        // no image is selected so, which what is typed next would replace
        const caret = Selection.findFrom($edge, isBefore ? -1 : 1, true);
        if (!caret || caret.from < $start.pos || caret.to > $start.end()) return false;
        view.dispatch(tr.setSelection(caret));
        return true;
      },
    },
  });
