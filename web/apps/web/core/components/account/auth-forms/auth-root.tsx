/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useSearchParams } from "react-router";
// nerve imports
import { Banner } from "@makeplane/propel/components/banner";
import { keepsSiteData } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
// helpers
import type { EAuthModes } from "@/helpers/authentication.helper";
// local imports
import { AuthHeader } from "./auth-header";
import { AuthPasswordForm } from "./password";

type TAuthRoot = {
  authMode: EAuthModes;
};

export const AuthRoot = observer(function AuthRoot(props: TAuthRoot) {
  const { authMode } = props;
  const { t } = useTranslation();
  // a session the browser does not keep lives in the page's memory (siteStorage): said before it is made
  const [sessionKept] = useState(keepsSiteData);
  //router
  const [searchParams] = useSearchParams();
  // query params: a workspace invitation's link, for the "join the workspace" title and the registration it lets
  // through (M3 design 7.4)
  const invitation_id = searchParams.get("invitation_id");
  const token = searchParams.get("token");

  return (
    <div className="mt-10 flex w-full flex-grow flex-col items-center justify-center py-6">
      <div className="relative flex w-full max-w-[22.5rem] flex-col gap-6">
        <AuthHeader invitationId={invitation_id} token={token} authMode={authMode} />
        {!sessionKept && <Banner placement="inline" variant="info" description={t("auth.session_not_kept")} />}
        <AuthPasswordForm
          mode={authMode}
          invitation={invitation_id && token ? { id: invitation_id, token } : undefined}
        />
      </div>
    </div>
  );
});
