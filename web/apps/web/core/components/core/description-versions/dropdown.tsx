/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { HistoryOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import type { DescriptionVersionOption } from "./root";
import { CustomMenu } from "@nerve/ui";
import { calculateTimeAgo } from "@nerve/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";
// local imports
import { DescriptionVersionsDropdownItem } from "./dropdown-item";
import type { TDescriptionVersionEntityInformation } from "./root";

type Props = {
  workspaceID: string | undefined;
  disabled: boolean;
  entityInformation: TDescriptionVersionEntityInformation;
  onVersionClick: (versionId: string) => void;
  versions: readonly DescriptionVersionOption[] | undefined;
};

export const DescriptionVersionsDropdown = observer(function DescriptionVersionsDropdown(props: Props) {
  const { disabled, entityInformation, onVersionClick, versions, workspaceID } = props;
  // store hooks
  const { getUserDetails } = useMember();
  // derived values
  const latestVersion = versions?.[0];
  const lastUpdatedAt = latestVersion?.lastSavedAt ?? entityInformation.createdAt;
  const lastUpdatedByUserDisplayName = latestVersion?.ownerId
    ? getUserDetails(latestVersion?.ownerId)?.display_name
    : entityInformation.createdByDisplayName;
  // translation
  const { t, language } = useTranslation();

  return (
    <CustomMenu
      label={
        <div className="flex min-w-0 items-center gap-1 text-tertiary">
          <span className="grid size-4 flex-shrink-0 place-items-center">
            <HistoryOutline className="size-3.5" />
          </span>
          {/* a name too long for the line is cut short, the time never: it goes below the name where there is no room */}
          <p className="flex min-w-0 flex-wrap gap-x-1 text-11">
            <span className="max-w-max grow basis-24 truncate">
              {t("description_versions.last_edited_by")}{" "}
              <span className="font-medium">{lastUpdatedByUserDisplayName || t("common.deactivated_user")}</span>
            </span>{" "}
            <span className="whitespace-normal">{calculateTimeAgo(lastUpdatedAt, language)}</span>
          </p>
        </div>
      }
      className="w-max max-w-full"
      buttonClassName="max-w-full"
      noBorder
      noChevron={disabled}
      placement="bottom-end"
      optionsClassName="w-[300px]"
      disabled={disabled}
      closeOnSelect
    >
      <p className="mb-1 text-11 font-medium text-tertiary">{t("description_versions.previously_edited_by")}</p>
      {versions?.map((version) => (
        <DescriptionVersionsDropdownItem
          workspaceID={workspaceID}
          key={version.id}
          onClick={onVersionClick}
          version={version}
        />
      ))}
    </CustomMenu>
  );
});
