/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { IssueUpdate } from "@nerve/api-client";

/** What a change adds to a set of a work item and takes out of it; none is in both. */
export type SetChange = { add?: readonly string[]; remove?: readonly string[] };

/** The sets of a work item that a change changes, each by what it adds and takes out, never as a whole. */
export type IssueSetChanges = { labels?: SetChange; assignees?: SetChange; modules?: SetChange };

type WholeSet = "label_ids" | "assignee_ids" | "module_ids";
type SetField = WholeSet | `${"add" | "remove"}_${WholeSet}`;

/**
 * A change of a work item as its editors send it (P7a spec 2.2, R3): an update's fields, but its sets as what is added
 * and taken out, which nerve makes of the sets the work item then has. A value that carries a whole set, as a work
 * item's fields do, is not a change: sent, it would undo what another has just changed. The cycle is one field and goes
 * as given.
 */
export type IssueChange = Omit<IssueUpdate, SetField> & { [field in WholeSet]?: never } & IssueSetChanges;
