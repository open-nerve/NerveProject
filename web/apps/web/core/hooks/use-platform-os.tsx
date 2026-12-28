/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// the device can't change mid-session, so detect it once at module load and return a stable reference
const PLATFORM_OS = Object.freeze({
  isMobile: typeof window !== "undefined" && /iPhone|iPad|iPod|Android/i.test(window.navigator.userAgent),
});

export const usePlatformOS = () => PLATFORM_OS;
