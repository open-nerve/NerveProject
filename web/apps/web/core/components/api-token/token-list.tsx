/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ReactNode } from "react";
import { observer } from "mobx-react";
// components
import { ApiTokenListItem } from "@/components/api-token/token-list-item";
import { ReadGate } from "@/components/common/read-gate";
import { APITokenSettingsLoader } from "@/components/ui/loader/settings/api-token";
// hooks
import { useApiTokens } from "@/hooks/store/user";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";

type Props = {
  /** What shows when the account has no token. */
  empty: ReactNode;
};

/**
 * The personal access tokens of the account of the tab's session, each of which can be revoked here: the
 * api-tokens page and the security page (M2 design 7.7) show it.
 */
export const ApiTokenList = observer(function ApiTokenList(props: Props) {
  const { empty } = props;
  // store hooks
  const { tokens, fetchTokens } = useApiTokens();

  // The list is fetched for each session, into the store of its own RootStore (M2 design 7.1): another account
  // or another sign-in is another key, and nothing of the list before shows.
  const read = useSessionSWR(["API_TOKENS"], () => fetchTokens());

  return (
    <ReadGate reads={[read]} held={tokens} loader={<APITokenSettingsLoader />}>
      {(held) =>
        held.length === 0 ? (
          empty
        ) : (
          <div>
            {held.map((token) => (
              <ApiTokenListItem key={token.id} token={token} />
            ))}
          </div>
        )
      }
    </ReadGate>
  );
});
