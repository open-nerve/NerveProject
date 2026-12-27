/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { useTranslation } from "@nerve/i18n";

/** What a copy of a work item or of a draft named name is called, in the page's language. */
export const copyName = (name: string, t: ReturnType<typeof useTranslation>["t"]) => t("common.copy_name", { name });
