/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// nerve imports
import type { ApiTokenCreate, ApiTokenCreated } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { EModalPosition, EModalWidth } from "@nerve/ui";
import { renderFormattedDate, csvDownload } from "@nerve/utils";
// components
import { SecretModal } from "@/components/common/secret-modal";
// hooks
import { useApiTokens } from "@/hooks/store/user";
import { useSecretOnce } from "@/hooks/use-secret-once";
// local imports
import { CreateApiTokenForm } from "./form";
import { GeneratedTokenDetails } from "./generated-token-details";

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

/** The dialog that creates an API token (M2 design 7.7). */
export function CreateApiTokenModal(props: Props) {
  const { isOpen, onClose } = props;
  return (
    <SecretModal isOpen={isOpen} onClose={onClose} position={EModalPosition.TOP} width={EModalWidth.XXL}>
      <CreateApiTokenDialog onClose={onClose} />
    </SecretModal>
  );
}

/**
 * The dialog's content, for one opening: the form, which says nerve's refusal itself, and once nerve has created the
 * token, the token, downloaded as a CSV too. A token whose page was left before nerve answered is neither shown nor
 * downloaded: the list has it, where it can be revoked.
 */
function CreateApiTokenDialog({ onClose }: Pick<Props, "onClose">) {
  const { createToken } = useApiTokens();
  const { t, language } = useTranslation();
  const { secret: created, busy, ask } = useSecretOnce<ApiTokenCreated>(onClose);

  const downloadSecretKey = (data: ApiTokenCreated) => {
    const column = (name: string) => t(`workspace_settings.settings.api_tokens.csv.${name}`);
    const csvData = {
      [column("title")]: data.label,
      [column("description")]: data.description,
      [column("expiry")]: data.expires_at
        ? (renderFormattedDate(data.expires_at, language) ?? "")
        : t("workspace_settings.settings.api_tokens.never_expires"),
      [column("secret_key")]: data.token,
    };

    csvDownload(csvData, `secret-key-${Date.now()}`);
  };

  const create = (data: ApiTokenCreate, refused: (error: unknown) => void) =>
    ask(() => createToken(data), {
      secretOf: (token) => token,
      done: (token, open) => {
        if (open) downloadSecretKey(token);
      },
      failed: (error) => refused(error),
    });

  if (created) return <GeneratedTokenDetails handleClose={onClose} tokenDetails={created} />;
  return <CreateApiTokenForm handleClose={onClose} busy={busy} onSubmit={create} />;
}
