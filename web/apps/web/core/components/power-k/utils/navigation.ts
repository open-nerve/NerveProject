/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// nerve imports
import { joinUrlPath } from "@nerve/utils";
// local imports
import type { TPowerKContext } from "../core/types";

/** Goes to the address of these segments; nowhere while the context lacks one of them. */
export const handlePowerKNavigate = (context: TPowerKContext, routerSegments: (string | undefined)[]) => {
  const segments = routerSegments.filter((segment) => segment !== undefined);
  if (segments.length === routerSegments.length) context.navigate(joinUrlPath(...segments));
};
