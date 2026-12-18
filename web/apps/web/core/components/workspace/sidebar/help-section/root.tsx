/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useState } from "react";
import { observer } from "mobx-react";
import { CodeOutline, GitCommitOutline, HelpOutline, PagesOutline } from "@makeplane/propel/icons";
import { REPOSITORY_URL } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// ui
import { CustomMenu } from "@nerve/ui";
// components
import { AppSidebarItem } from "@/components/sidebar/sidebar-item";
import { VersionNumber } from "@/components/global/version-number";
// hooks
import { useInstance } from "@/hooks/store/use-instance";
import { usePowerK } from "@/hooks/store/use-power-k";

export const HelpMenuRoot = observer(function HelpMenuRoot() {
  // store hooks
  const { t } = useTranslation();
  const { toggleShortcutsListModal } = usePowerK();
  const { config } = useInstance();
  // states
  const [isNeedHelpOpen, setIsNeedHelpOpen] = useState(false);

  return (
    <CustomMenu
      customButton={
        <AppSidebarItem
          variant="button"
          item={{
            icon: <HelpOutline className="size-5" />,
            isActive: isNeedHelpOpen,
          }}
        />
      }
      // customButtonClassName="relative grid place-items-center rounded-md p-1.5 outline-none"
      menuButtonOnClick={() => !isNeedHelpOpen && setIsNeedHelpOpen(true)}
      onMenuClose={() => setIsNeedHelpOpen(false)}
      placement="bottom-end"
      maxHeight="lg"
      closeOnSelect
    >
      <CustomMenu.MenuItem onClick={() => window.open(REPOSITORY_URL, "_blank", "noopener,noreferrer")}>
        <div className="flex items-center gap-x-2 rounded-sm text-11">
          <PagesOutline className="h-3.5 w-3.5 text-secondary" height={14} width={14} />
          <span className="text-11">{t("documentation")}</span>
        </div>
      </CustomMenu.MenuItem>
      <CustomMenu.MenuItem onClick={() => window.open("/api-docs", "_blank", "noopener,noreferrer")}>
        <div className="flex items-center gap-x-2 rounded-sm text-11">
          <CodeOutline className="h-3.5 w-3.5 text-secondary" height={14} width={14} />
          <span className="text-11">{t("api_documentation")}</span>
        </div>
      </CustomMenu.MenuItem>
      {/* the running build's source, GET /instance's source_url (AGPL-3.0 section 13; M8 P7c spec §2.8) */}
      {config && (
        <CustomMenu.MenuItem onClick={() => window.open(config.source_url, "_blank", "noopener,noreferrer")}>
          <div className="flex items-center gap-x-2 rounded-sm text-11">
            <GitCommitOutline className="h-3.5 w-3.5 text-secondary" height={14} width={14} />
            <span className="text-11">{t("source_code")}</span>
          </div>
        </CustomMenu.MenuItem>
      )}
      <div className="my-1 border-t border-subtle" />
      <CustomMenu.MenuItem onClick={() => toggleShortcutsListModal(true)}>
        <span className="text-11">{t("keyboard_shortcuts")}</span>
      </CustomMenu.MenuItem>
      <div className="mt-1 border-t border-subtle px-1 pt-2 text-11 text-secondary">
        <VersionNumber />
      </div>
    </CustomMenu>
  );
});
