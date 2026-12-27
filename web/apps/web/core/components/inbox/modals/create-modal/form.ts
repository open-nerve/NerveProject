/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IntakeIssueCreate } from "@nerve/api-client";

/** What the form of a new submission holds; target_date is empty while no day is due. */
export type IntakeForm = Required<IntakeIssueCreate>;

/** Changes some of what the form holds. */
export type ChangeIntakeForm = (change: Partial<IntakeForm>) => void;
