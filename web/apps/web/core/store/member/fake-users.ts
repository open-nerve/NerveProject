/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A user as nerve gives him with a membership, of a workspace or of a project, for the tests of the members' stores and
// pages. It builds no store, so that the projects' fakes give him too without the account's store, which imports the
// tab's session.

import type { MemberUser, User } from "@nerve/api-client";

/** A user as nerve gives him with his membership: the name names him. */
export function userOf(name: string): MemberUser {
  return {
    id: `u-${name}`,
    display_name: name,
    first_name: name,
    last_name: "Doe",
    avatar_asset_id: null,
    avatar_url: null,
    avatar_url_expires_at: null,
    email: `${name}@example.com`,
  };
}

/** The signed-in account; membership responses deliberately carry fewer fields. */
export function accountOf(name: string): User {
  return {
    ...userOf(name),
    email: `${name}@example.com`,
    user_timezone: "UTC",
    avatar_asset_id: null,
    cover_image_asset_id: null,
    avatar_url_expires_at: null,
    cover_image_url_expires_at: null,
    cover_image_url: null,
    created_at: "2026-10-30T00:00:00Z",
  };
}
