/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import { useTheme } from "next-themes";
import { Languages } from "lucide-react";
import { CalendarOutline, GlobeOutline, PaletteOutline } from "@makeplane/propel/icons";
// nerve imports
import type { ProfileUpdate, Theme } from "@nerve/api-client";
import { followInSession, sessionGuard } from "@/lib/in-session";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { useTranslation } from "@nerve/i18n";
import { setToast, TOAST_TYPE } from "@nerve/propel/toast";
// components
import { PowerKPreferencesLanguagesMenu } from "@/components/power-k/ui/pages/preferences/languages-menu";
import { PowerKPreferencesStartOfWeekMenu } from "@/components/power-k/ui/pages/preferences/start-of-week-menu";
import { PowerKPreferencesThemesMenu } from "@/components/power-k/ui/pages/preferences/themes-menu";
import { PowerKPreferencesTimezonesMenu } from "@/components/power-k/ui/pages/preferences/timezone-menu";
import { pageOf } from "@/components/power-k/utils/page";
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
// hooks
import { useUser, useUserProfile } from "@/hooks/store/user";

/**
 * Preferences commands - Preferences related commands
 */
export const usePowerKPreferencesCommands = (): TPowerKCommandConfig[] => {
  // store hooks
  const { setTheme } = useTheme();
  const { updateCurrentUser } = useUser();
  const { updateUserProfile, updateUserTheme } = useUserProfile();
  // translation
  const { t } = useTranslation();
  const refuse = useRefusalToast();

  const handleUpdateTheme = useCallback(
    async (newTheme: Theme) => {
      const inSession = sessionGuard();
      try {
        const confirmed = await updateUserTheme(newTheme);
        if (!inSession()) return;
        setTheme(confirmed.theme);
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("power_k.preferences_actions.toast.theme.updated"),
          message: t("power_k.preferences_actions.toast.theme.reloading"),
        });
        window.location.reload();
      } catch (error) {
        if (inSession()) refuse(error);
      }
    },
    [setTheme, updateUserTheme, t, refuse]
  );

  const handleUpdateTimezone = useCallback(
    (value: string) =>
      followInSession(() => updateCurrentUser({ user_timezone: value }), {
        done: () =>
          setToast({
            type: TOAST_TYPE.SUCCESS,
            title: t("toast.success"),
            message: t("power_k.preferences_actions.toast.timezone.success"),
          }),
        failed: refuse,
      }),
    [updateCurrentUser, t, refuse]
  );

  const handleUpdateUserProfile = useCallback(
    (payload: ProfileUpdate) =>
      followInSession(() => updateUserProfile(payload), {
        done: () =>
          setToast({
            type: TOAST_TYPE.SUCCESS,
            title: t("toast.success"),
            message: t("power_k.preferences_actions.toast.generic.success"),
          }),
        failed: refuse,
      }),
    [updateUserProfile, t, refuse]
  );

  return [
    {
      id: "update_interface_theme",
      group: "preferences",
      type: "change-page",
      i18n_placeholder: "power_k.page_placeholders.update_theme",
      page: pageOf(PowerKPreferencesThemesMenu, handleUpdateTheme),
      i18n_title: "power_k.preferences_actions.update_theme",
      icon: PaletteOutline,
      isEnabled: () => true,
      isVisible: () => true,
      closeOnSelect: true,
    },
    {
      id: "update_timezone",
      group: "preferences",
      i18n_placeholder: "power_k.page_placeholders.update_timezone",
      page: pageOf(PowerKPreferencesTimezonesMenu, handleUpdateTimezone),
      type: "change-page",
      i18n_title: "power_k.preferences_actions.update_timezone",
      icon: GlobeOutline,
      isEnabled: () => true,
      isVisible: () => true,
      closeOnSelect: true,
    },
    {
      id: "update_start_of_week",
      group: "preferences",
      i18n_placeholder: "power_k.page_placeholders.update_start_of_week",
      page: pageOf(PowerKPreferencesStartOfWeekMenu, (day) => handleUpdateUserProfile({ start_of_the_week: day })),
      type: "change-page",
      i18n_title: "power_k.preferences_actions.update_start_of_week",
      icon: CalendarOutline,
      isEnabled: () => true,
      isVisible: () => true,
      closeOnSelect: true,
    },
    {
      id: "update_interface_language",
      group: "preferences",
      i18n_placeholder: "power_k.page_placeholders.update_language",
      page: pageOf(PowerKPreferencesLanguagesMenu, (language) => handleUpdateUserProfile({ language })),
      type: "change-page",
      i18n_title: "power_k.preferences_actions.update_language",
      icon: Languages,
      isEnabled: () => true,
      isVisible: () => true,
      closeOnSelect: true,
    },
  ];
};
