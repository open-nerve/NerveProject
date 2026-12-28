/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Link } from "react-router";
import { SITE_NAME } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// ui
import { Button } from "@nerve/propel/button";
// components
import { PageMain } from "@/components/common/page-main";
import { PageHead } from "@/components/core/page-title";
// images
import Image404 from "@/app/assets/404.svg?url";
// types
import type { Route } from "./+types/not-found";

export const meta: Route.MetaFunction = () => [{ title: SITE_NAME }, { name: "robots", content: "noindex, nofollow" }];

function PageNotFound() {
  const { t } = useTranslation();

  return (
    <PageMain className="h-full w-full overflow-hidden bg-surface-1">
      <PageHead title={t("page_not_found.tab_title")} />
      <div className="grid h-full place-items-center p-4">
        <div className="space-y-8 text-center">
          <div className="relative mx-auto h-60 w-60 lg:h-80 lg:w-80">
            <img src={Image404} className="h-full w-full object-contain" alt="" />
          </div>
          <div className="space-y-2">
            <h3 className="text-16 font-semibold">{t("page_not_found.title")}</h3>
            <p className="text-13 text-secondary">{t("page_not_found.description")}</p>
          </div>
          <Link to="/">
            <span className="flex justify-center">
              <Button variant="secondary" size="lg">
                {t("page_not_found.go_home")}
              </Button>
            </span>
          </Link>
        </div>
      </div>
    </PageMain>
  );
}

export default PageNotFound;
