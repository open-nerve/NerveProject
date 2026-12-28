/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useEffect, useState } from "react";
import { Command } from "cmdk";
import { observer } from "mobx-react";
// nerve imports
import type { Theme } from "@nerve/api-client";
import { THEME_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// local imports
import { PowerKModalCommandItem } from "../../modal/command-item";

type Props = {
  handleSelect: (theme: Theme) => void;
};

export const PowerKPreferencesThemesMenu = observer(function PowerKPreferencesThemesMenu(props: Props) {
  const { handleSelect } = props;
  // hooks
  const { t } = useTranslation();
  // states
  const [mounted, setMounted] = useState(false);

  // useEffect only runs on the client, so now we can safely show the UI
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  return (
    <Command.Group>
      {THEME_OPTIONS.map((theme) => (
        <PowerKModalCommandItem
          key={theme.value}
          onSelect={() => handleSelect(theme.value)}
          label={t(theme.i18n_label)}
        />
      ))}
    </Command.Group>
  );
});
