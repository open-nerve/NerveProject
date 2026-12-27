/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ProjectFeatureSettingsPage } from "@/components/settings/project/content/feature-page";
// local imports
import type { Route } from "./+types/page";

export default function FeaturesModulesSettingsPage({ params }: Route.ComponentProps) {
  return (
    <ProjectFeatureSettingsPage feature="modules" projectId={params.projectId} workspaceSlug={params.workspaceSlug} />
  );
}
