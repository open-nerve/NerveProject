/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

/** Whether element is out of reach, with the part of the page it is in: inert, or held back by a dialog or a menu. */
export const isOutOfReach = (element: Element) => element.closest('[inert], [aria-hidden="true"]') !== null;
