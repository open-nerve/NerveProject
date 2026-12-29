/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { PlainButton } from "@nerve/propel/button";
import { cn } from "@nerve/utils";
// local imports
import { useStateChanges } from "../use-state-changes";

type TStateMarksAsDefault = {
  stateId: string;
  /** The state's name, which names the button on each state that may become the default. */
  stateName: string;
  isDefault: boolean;
};

export const StateMarksAsDefault = observer(function StateMarksAsDefault(props: TStateMarksAsDefault) {
  const { stateId, stateName, isDefault } = props;
  const { markDefault } = useStateChanges();
  const { t } = useTranslation();
  // states
  const [isLoading, setIsLoading] = useState(false);

  // busy until the page has followed nerve's answer; a refusal is said in a toast
  const handleMarkAsDefault = async () => {
    if (isDefault) return;
    setIsLoading(true);
    await markDefault(stateId);
    setIsLoading(false);
  };

  return (
    <PlainButton
      className={cn(
        "text-11 whitespace-nowrap transition-colors",
        isDefault ? "text-tertiary" : "text-secondary hover:text-primary"
      )}
      loading={isLoading}
      disabled={isDefault}
      onClick={handleMarkAsDefault}
      // every state but the default offers this, so it says which state, after the words it shows (the default's and
      // the one being marked are one each, named by their words alone)
      aria-label={
        isDefault || isLoading ? undefined : t("project_settings.states.default.mark_item", { name: stateName })
      }
    >
      {t(
        isLoading
          ? "project_settings.states.default.marking"
          : isDefault
            ? "project_settings.states.default.is_default"
            : "project_settings.states.default.mark"
      )}
    </PlainButton>
  );
});
