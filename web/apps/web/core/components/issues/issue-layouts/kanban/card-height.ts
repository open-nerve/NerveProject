/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IIssueDisplayProperties } from "@nerve/types";
import { ROW_PROPERTIES } from "../properties/row-properties";

const inEachCard = (Object.keys(ROW_PROPERTIES) as (keyof IIssueDisplayProperties)[]).filter(
  (property) => ROW_PROPERTIES[property]?.inEach
);

/** About how high a board's cards are, by what the display shows on each: the room a card keeps until it is drawn. */
export function getApproximateCardHeight(shown: IIssueDisplayProperties | undefined): number {
  if (!shown) return 100;
  const count = inEachCard.filter((property) => shown[property]).length;
  // the properties take a line, more than three of them two
  return 46 + (shown.key ? 24 : 0) + (count > 3 ? 60 : count > 0 ? 32 : 0);
}
