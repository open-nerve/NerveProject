/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId } from "react";
// nerve imports
import type { ApiToken } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
// store
import { ALL_CALLS } from "@/store/user/api-call.store";

type Props = {
  /** The filter chosen: ALL_CALLS, or a token's id. */
  value: string;
  /** The caller's tokens, once nerve listed them. */
  tokens: ApiToken[] | undefined;
  onChange: (filter: string) => void;
};

/**
 * Which calls the log shows (M8 P4 spec 2.8, R6): all of them, or those of one of the caller's tokens, by its name. A
 * revoked token is no longer on his list, so it is no choice here; its calls are among all of them. A select, labelled,
 * which the keyboard works as any.
 */
export function ApiCallTokenFilter(props: Props) {
  const { value, tokens, onChange } = props;
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="flex items-center gap-2 text-13">
      <label htmlFor={id} className="text-secondary">
        {t("account_settings.api_calls.filter.label")}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-7 rounded-sm border-[0.5px] border-strong bg-layer-1 px-2 text-primary"
      >
        <option value={ALL_CALLS}>{t("account_settings.api_calls.filter.all")}</option>
        {(tokens ?? []).map((token) => (
          <option key={token.id} value={token.id}>
            {token.label}
          </option>
        ))}
      </select>
    </div>
  );
}
