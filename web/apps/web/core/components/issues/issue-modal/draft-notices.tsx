/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
import type { DraftField } from "@/lib/draft-input";

/** Each field of a draft, as its form names it. */
const FIELD_NAMES: Record<DraftField, string> = {
  project_id: "common.project",
  name: "common.title",
  description_html: "common.description",
  state_id: "common.state",
  priority: "common.priority",
  assignee_ids: "common.assignees",
  label_ids: "common.labels",
  parent_id: "common.parent",
  start_date: "common.order_by.start_date",
  target_date: "common.order_by.due_date",
  cycle_id: "common.cycle",
  module_ids: "common.modules",
};

type ConflictProps = {
  fields: readonly DraftField[];
  /** Whether the draft is the one a copy is kept in, which its form is not of: taken, the form goes. */
  isOfCopy: boolean;
  keep: () => void;
  take: () => void;
};

/** Says which fields were changed elsewhere as well as in the form, and asks which of the two is to stay. */
export function DraftConflictNotice({ fields, isOfCopy, keep, take }: ConflictProps) {
  const { t, language } = useTranslation();
  const names = new Intl.ListFormat(language).format(fields.map((field) => t(FIELD_NAMES[field])));
  return (
    <div role="alert" className="space-y-1 px-5 text-13">
      <p>{t(isOfCopy ? "content_files.copy.conflict" : "content_files.draft.conflict", { fields: names })}</p>
      <div className="flex items-center gap-3">
        <button type="button" className="font-medium text-accent-primary" onClick={keep}>
          {t("content_files.draft.keep_mine")}
        </button>
        <button type="button" className="font-medium text-accent-primary" onClick={take}>
          {t(isOfCopy ? "content_files.copy.use_draft" : "content_files.draft.use_latest")}
        </button>
      </div>
    </div>
  );
}

/** Says that the draft of the form is no longer among the drafts, and what can become of what the form holds. */
export function DraftGoneNotice() {
  const { t } = useTranslation();
  return (
    <p role="alert" className="px-5 text-13">
      {t("content_files.draft.gone")}
    </p>
  );
}
