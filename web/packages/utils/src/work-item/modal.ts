/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export function getChangedIssuefields<T extends object>(formData: T, dirtyFields: Partial<Record<keyof T, boolean>>) {
  const changed: Partial<T> = {};
  for (const key of Object.keys(dirtyFields) as (keyof T)[]) {
    if (dirtyFields[key]) changed[key] = formData[key];
  }
  return changed;
}
