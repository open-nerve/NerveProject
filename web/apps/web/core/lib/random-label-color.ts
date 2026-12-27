/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { LABEL_COLOR_OPTIONS } from "@nerve/constants";

/** The color a new label starts in. */
export const randomLabelColor = () => LABEL_COLOR_OPTIONS[Math.floor(Math.random() * LABEL_COLOR_OPTIONS.length)];
