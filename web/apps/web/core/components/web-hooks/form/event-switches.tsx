/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Switch } from "@makeplane/propel/components/switch";
// nerve imports
import type { WebhookCreate } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";

/** The kinds of events a webhook takes, each a field of its own (the contract's Webhook). */
const KINDS = ["project", "issue", "cycle", "module", "issue_comment"] as const;

/** Whether a webhook takes each kind of events. */
export type WebhookEventKinds = Required<Pick<WebhookCreate, (typeof KINDS)[number]>>;

/** None of the kinds, as nerve makes a webhook whose kinds are left out. */
export const NO_EVENT_KINDS: WebhookEventKinds = {
  project: false,
  issue: false,
  cycle: false,
  module: false,
  issue_comment: false,
};

type Props = {
  value: WebhookEventKinds;
  onChange: (kind: keyof WebhookEventKinds, isOn: boolean) => void;
};

/**
 * The kinds of events a webhook takes (M8 P4 spec 2.4): a switch for each of the five, named and explained, any of
 * them on or off; no "everything" choice, which would be another rule of the same fields (M8 design 7).
 */
export function WebhookEventSwitches(props: Props) {
  const { value, onChange } = props;
  const { t } = useTranslation();
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-13 font-medium">{t("workspace_settings.settings.webhooks.modal.question")}</legend>
      {KINDS.map((kind) => (
        <div key={kind} className="flex items-start justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-13 text-primary">{t(`workspace_settings.settings.webhooks.events.${kind}.label`)}</div>
            <div className="text-11 text-tertiary">
              {t(`workspace_settings.settings.webhooks.events.${kind}.description`)}
            </div>
          </div>
          <Switch
            size="sm"
            checked={value[kind]}
            onCheckedChange={(checked) => onChange(kind, checked)}
            aria-label={t(`workspace_settings.settings.webhooks.events.${kind}.label`)}
          />
        </div>
      ))}
    </fieldset>
  );
}
