/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
import { EmptyStateDetailed } from "@nerve/propel/empty-state";
import { handFocus } from "@/lib/focus";

type Props = {
  /** Clears the conditions of the page's filter. */
  onClear: () => unknown;
  disabled?: boolean;
};

/**
 * A page of work items whose conditions match none: they are cleared here. The button goes as it is pressed, so it hands
 * the focus to the list it stands in (IssueListFrame), which stays while that is read again, whatever it then shows.
 */
export function NoMatchEmptyState({ onClear, disabled }: Props) {
  const { t } = useTranslation();
  return (
    <EmptyStateDetailed
      assetKey="search"
      title={t("common_empty_state.search.title")}
      description={t("common_empty_state.search.description")}
      actions={[
        {
          label: t("project_issues.empty_state.issues_empty_filter.secondary_button.text"),
          onClick: ({ currentTarget }) => {
            const list = currentTarget.closest("[data-issue-list]");
            handFocus(currentTarget, () => list);
            onClear();
          },
          disabled,
          variant: "secondary",
        },
      ]}
    />
  );
}
