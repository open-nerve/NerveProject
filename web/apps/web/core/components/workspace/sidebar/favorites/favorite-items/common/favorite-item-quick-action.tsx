/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { MoreHorizontalOutline, StarFilled } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { CustomMenu } from "@nerve/ui";
// helpers
import { cn } from "@nerve/utils";

type Props = {
  /** The row's name, which names its menu. */
  name: string;
  isMenuActive: boolean;
  onChange: (value: boolean) => void;
  onRemove: () => void;
};

/**
 * A favorite's row's menu (M7/P7 spec 2.3): named by the row (M3 closeout's rule), shown as the pointer or the focus is
 * in the row; it removes the favorite.
 */
export const FavoriteItemQuickAction = observer(function FavoriteItemQuickAction(props: Props) {
  const { name, isMenuActive, onChange, onRemove } = props;
  // translation
  const { t } = useTranslation();

  return (
    <CustomMenu
      customButton={<MoreHorizontalOutline className="size-4" aria-hidden="true" />}
      customButtonClassName="grid place-items-center rounded-sm p-0.5 text-placeholder hover:bg-layer-1"
      menuButtonOnClick={() => onChange(true)}
      onMenuClose={() => onChange(false)}
      className={cn(
        "pointer-events-none flex-shrink-0 opacity-0 group-focus-within/project-item:pointer-events-auto group-focus-within/project-item:opacity-100 group-hover/project-item:pointer-events-auto group-hover/project-item:opacity-100",
        {
          "pointer-events-auto opacity-100": isMenuActive,
        }
      )}
      placement="bottom-start"
      ariaLabel={t("common.item_options", { name })}
    >
      <CustomMenu.MenuItem onClick={onRemove}>
        <span className="flex items-center justify-start gap-2">
          <StarFilled className="text-yellow-500 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
          <span>{t("favorite_item.remove")}</span>
        </span>
      </CustomMenu.MenuItem>
    </CustomMenu>
  );
});
