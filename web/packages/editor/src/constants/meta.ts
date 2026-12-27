/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export enum CORE_EDITOR_META {
  ADD_TO_HISTORY = "addToHistory",
  /** The transaction puts another document, read from { html }, in place of the old one, which is not to be undone to. */
  REPLACES_DOCUMENT = "replacesDocument",
  /**
   * The transaction gives the document something that it lacked, such as cells of a table, and nothing else ("made"), or
   * takes back what others have so given it since the last undo ("undone").
   */
  REPAIRS = "repairs",
}
