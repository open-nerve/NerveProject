/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isEqual } from "lodash-es";

/**
 * The fields of a form's values that differ from opened, those it opened with: what a form that changes something
 * sends, those alone, so that what someone else has changed meanwhile of the others stays.
 */
export function changedFields<T extends object>(opened: T, values: T): Partial<T> {
  const fields = Object.keys(values) as (keyof T)[];
  return Object.fromEntries(
    fields.filter((field) => !isEqual(values[field], opened[field])).map((field) => [field, values[field]])
  ) as Partial<T>;
}

/** Whether a change holds no field: nothing to send. */
export const isEmptyChange = (change: object): boolean => Object.keys(change).length === 0;
