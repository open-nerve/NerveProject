/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { observer } from "mobx-react";
// nerve imports
import type { Webhook } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";

/** Whether the caller owns the webhook: the admin whose reads decide what it delivers (M8 design 3.6). */
function useOwnsWebhook(webhook: Pick<Webhook, "owner_id">): boolean {
  const { data: user } = useUser();
  return webhook.owner_id === user?.id;
}

/**
 * What a caller who does not own the webhook reads before a change of his, which makes him its owner (M8 P4 spec R1,
 * M8 design 3.6): what it then delivers and which of its deliveries he sees, with its URL now, which another admin may
 * have changed; nothing for its owner. Deleting it and its test delivery take nothing over, and say nothing of it.
 */
export function useTakeoverNote(webhook: Pick<Webhook, "owner_id" | "url">): string | null {
  const { t } = useTranslation();
  return useOwnsWebhook(webhook) ? null : t("workspace_settings.settings.webhooks.takeover.note", { url: webhook.url });
}

/**
 * Says once more that the caller took the webhook over (M8 P4 spec R1), given the webhook as he changed it and nerve's
 * answer: when that answer made him the owner of a webhook another admin owned. A page calls it as it follows the
 * answer, in the session it was sent in (followInSession).
 */
export function useTakeoverNotice(): (before: Pick<Webhook, "owner_id">, after: Pick<Webhook, "owner_id">) => void {
  const { t } = useTranslation();
  const { data: user } = useUser();
  return (before, after) => {
    if (before.owner_id !== user?.id && after.owner_id === user?.id)
      setToast({
        type: TOAST_TYPE.SUCCESS,
        title: t("toast.success"),
        message: t("workspace_settings.settings.webhooks.takeover.done"),
      });
  };
}

/**
 * The line that names the webhook's owner: you, the caller; a member of the workspace by name; or an account no longer
 * in it. None until the workspace's members are read, but for the caller's own.
 */
export function useWebhookOwnerLine(webhook: Pick<Webhook, "owner_id">, workspaceSlug: string): string | null {
  const { t } = useTranslation();
  const mine = useOwnsWebhook(webhook);
  const {
    workspace: { getMemberships },
  } = useMember();
  const memberships = getMemberships(workspaceSlug);
  const owner = memberships?.[webhook.owner_id];
  if (mine) return t("workspace_settings.settings.webhooks.owner.you");
  if (owner?.is_active)
    return t("workspace_settings.settings.webhooks.owner.named", { name: owner.member.display_name });
  return memberships ? t("workspace_settings.settings.webhooks.owner.left") : null;
}

type Props = {
  webhook: Webhook;
  /** The slug of the workspace the route names, whose webhook this is. */
  workspaceSlug: string;
};

/**
 * A webhook's owner on its page (M8 P4 spec 2.5, R1), and for a caller who is not its owner, what a change of his does
 * to it: always shown, before anything on the page he may change.
 */
export const WebhookOwner = observer(function WebhookOwner(props: Props) {
  const { webhook, workspaceSlug } = props;
  const line = useWebhookOwnerLine(webhook, workspaceSlug);
  const note = useTakeoverNote(webhook);
  return (
    <div className="space-y-2">
      {line && <p className="text-13 text-secondary">{line}</p>}
      {note && (
        <p className="rounded-md border-[0.5px] border-subtle bg-warning-subtle px-3 py-2 text-13 break-words text-primary">
          {note}
        </p>
      )}
    </div>
  );
});
