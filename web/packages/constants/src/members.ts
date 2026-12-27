/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Member property constants - Single source of truth for member spreadsheet properties

export type TMemberOrderByOptions =
  | "display_name"
  | "-display_name"
  | "full_name"
  | "-full_name"
  | "email"
  | "-email"
  | "joining_date"
  | "-joining_date"
  | "role"
  | "-role";

export interface IProjectMemberDisplayProperties {
  full_name: boolean;
  display_name: boolean;
  email: boolean;
  joining_date: boolean;
  role: boolean;
}

export const MEMBER_PROPERTY_DETAILS: {
  [key in keyof IProjectMemberDisplayProperties]: {
    i18n_title: string;
    ascendingOrderKey: TMemberOrderByOptions;
    i18n_ascending_title: string;
    descendingOrderKey: TMemberOrderByOptions;
    i18n_descending_title: string;
    isSortingAllowed: boolean;
  };
} = {
  full_name: {
    i18n_title: "project_members.full_name",
    ascendingOrderKey: "full_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-full_name",
    i18n_descending_title: "common.sort.ends.z",
    isSortingAllowed: true,
  },
  display_name: {
    i18n_title: "project_members.display_name",
    ascendingOrderKey: "display_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-display_name",
    i18n_descending_title: "common.sort.ends.z",
    isSortingAllowed: true,
  },
  email: {
    i18n_title: "project_members.email",
    ascendingOrderKey: "email",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-email",
    i18n_descending_title: "common.sort.ends.z",
    isSortingAllowed: true,
  },
  joining_date: {
    i18n_title: "project_members.joining_date",
    ascendingOrderKey: "joining_date",
    i18n_ascending_title: "common.sort.ends.old",
    descendingOrderKey: "-joining_date",
    i18n_descending_title: "common.sort.ends.new",
    isSortingAllowed: true,
  },
  role: {
    i18n_title: "project_members.role",
    ascendingOrderKey: "role",
    i18n_ascending_title: "role_details.guest.title",
    descendingOrderKey: "-role",
    i18n_descending_title: "role_details.admin.title",
    isSortingAllowed: true,
  },
};
