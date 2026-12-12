/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
// hooks
import { useInstance } from "@/hooks/store/use-instance";

/** GET /instance's word for a version or a commit the build was not given (api/modules/instance.yaml). */
const UNKNOWN = "unknown";

/**
 * The help menu's last line (M8 P7a spec §2.4): what the running nerve says it is, "Nerve v0.1.0 (abc1234)" with the
 * commit's first seven characters, "Nerve v0.1.0" when the commit is unknown, "Nerve (version unknown)" when the
 * version is. InstanceWrapper loads the instance's information before any page renders; without it, nothing.
 */
export const VersionNumber = observer(function VersionNumber() {
  const { t } = useTranslation();
  const { config } = useInstance();
  if (!config) return null;
  const { version, commit } = config;
  if (version === UNKNOWN) return <span>{t("build_version_unknown")}</span>;
  if (commit === UNKNOWN) return <span>{t("build_version", { version })}</span>;
  return <span>{t("build_version_commit", { version, commit: commit.slice(0, 7) })}</span>;
});
