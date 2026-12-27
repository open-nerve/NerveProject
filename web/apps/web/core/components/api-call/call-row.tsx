/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import type { ApiCall, ApiToken } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { renderFormattedDate, renderFormattedTime } from "@nerve/utils";
// hooks
import { useCopyText } from "@/hooks/use-copy-link";

/** What a cell shows of nothing known: no address, no client. */
const NONE = "—";

type Props = {
  call: ApiCall;
  /** The caller's tokens, once nerve listed them: a token's call is named by its token. */
  tokens: ApiToken[] | undefined;
};

/**
 * A write of the caller's, as the log lists it (M8 P4 spec 2.8; M8 design 3.8): when it was logged; its method and
 * path, the operation's route under them where they differ; its status, a 499 said to be a client that went away
 * before the answer; how long it took; its credential, a session, or the token by its name ("token" until the tokens
 * are in, "revoked token" for one no longer on the list); the client's address and user agent, cut to the column, the
 * whole of it its tooltip; its request id, which its button copies.
 */
export function ApiCallRow(props: Props) {
  const { call, tokens } = props;
  const { t, language } = useTranslation();
  const copyText = useCopyText();
  const at = call.created_at;

  const credential = () => {
    if (call.credential_kind === "session") return t("account_settings.api_calls.credential.session");
    if (tokens === undefined) return t("account_settings.api_calls.credential.token");
    const token = tokens.find((listed) => listed.id === call.api_token_id);
    return token ? token.label : t("account_settings.api_calls.credential.revoked");
  };

  return (
    <tr className="border-b-[0.5px] border-subtle align-top text-13 text-primary">
      <td className="py-2 pr-4 whitespace-nowrap">
        <time dateTime={at}>{`${renderFormattedDate(at, language)} ${renderFormattedTime(at)}`}</time>
      </td>
      <td className="py-2 pr-4">
        <span className="break-all">{`${call.method} ${call.path}`}</span>
        {call.route !== call.path && <span className="block text-11 break-all text-tertiary">{call.route}</span>}
      </td>
      <td className="py-2 pr-4 whitespace-nowrap">
        {call.status === 499 ? t("account_settings.api_calls.client_gone") : String(call.status)}
      </td>
      <td className="py-2 pr-4 whitespace-nowrap">
        {t("account_settings.api_calls.duration", { ms: call.duration_ms })}
      </td>
      <td className="py-2 pr-4">{credential()}</td>
      <td className="py-2 pr-4 whitespace-nowrap">{call.ip ?? NONE}</td>
      <td className="py-2 pr-4">
        <span className="block max-w-48 truncate" title={call.user_agent === "" ? undefined : call.user_agent}>
          {call.user_agent === "" ? NONE : call.user_agent}
        </span>
      </td>
      <td className="py-2">
        <button
          type="button"
          title={t("account_settings.api_calls.copy_request_id")}
          onClick={() => void copyText(call.request_id, t("account_settings.api_calls.request_id_copied"))}
          className="text-11 break-all text-secondary hover:text-primary"
        >
          {call.request_id}
        </button>
      </td>
    </tr>
  );
}
