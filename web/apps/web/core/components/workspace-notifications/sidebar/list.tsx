/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { cn } from "@nerve/utils";
// components
import { ReadGate } from "@/components/common/read-gate";
// hooks
import { useNotifications } from "@/hooks/store/use-notifications";
import { useNextPage } from "@/hooks/use-next-page";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { toFirstNew } from "@/lib/focus";
import { followInSession } from "@/lib/in-session";
// local imports
import { NotificationItem } from "../card/item";
import { useNotificationPageState } from "../page-state";
import { useNotificationList } from "../use-notification-list";
import { NotificationEmptyState } from "./empty-state";
import { NotificationsLoader } from "./loader";
import { useCardFocus } from "./use-card-focus";

/** The list's own element, which the focus has once no card is left: its ring inside its edge, as the cards' have. */
const REGION = "focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent-strong";

/**
 * The list of the notifications page's tab (P4 spec 2.6, R7, R21): the route's workspace's notifications its filters
 * select, as nerve gives them a page at a time (useNotificationList). Until nerve answers, a wait; why nerve could not
 * give it, with a retry (ReadGate: never a wait that does not end, nor in place of the cards held); the tab's empty state; else a card for each, and "Load more"
 * while nerve gives a cursor, even over a page of no rows (its rows archived or snoozed away, re-93 m6), out of use
 * while it reads the next page, a toast saying why nerve could not. As a card that holds the focus leaves it (its own
 * archive or snooze), the focus goes to the next card, else the previous, else the list itself, focusable from script
 * whatever it shows (useCardFocus), and marked (data-notification-list) for the preview's landing as it leaves its
 * notification (useNotificationLanding). No region is named "Notifications": that is the toasts' (the e2e's toast).
 */
export const NotificationList = observer(function NotificationList() {
  const { t } = useTranslation();
  const { filters } = useNotificationPageState();
  const { workspace, page, read } = useNotificationList(filters);
  const { fetchMore } = useNotifications();
  const refusalToast = useRefusalToast();
  const [loadingMore, setLoadingMore] = useState(false);
  const { region, focusIn, focusOut } = useCardFocus(page?.data.map((notification) => notification.id) ?? []);

  const loadMore = async () => {
    if (!workspace) return;
    setLoadingMore(true);
    await followInSession(() => fetchMore(workspace, filters), { failed: refusalToast });
    setLoadingMore(false);
  };
  const nextPage = useNextPage({
    reading: loadingMore,
    load: () => void loadMore(),
    onward: toFirstNew(() => region.current?.querySelectorAll("li"), "button"),
  });

  if (!workspace) return null;

  return (
    <ReadGate reads={[read]} held={page} loader={<NotificationsLoader />}>
      {(held) =>
        held.data.length === 0 && held.next_cursor === null ? (
          <div
            ref={region}
            tabIndex={-1}
            data-notification-list
            className={cn("flex size-full items-center justify-center", REGION)}
          >
            <NotificationEmptyState tab={filters.tab} />
          </div>
        ) : (
          <div ref={region} tabIndex={-1} data-notification-list className={REGION}>
            <ul>
              {held.data.map((notification) => (
                <li
                  key={notification.id}
                  data-notification-id={notification.id}
                  onFocus={(event) => focusIn(notification.id, event.target)}
                  onBlur={(event) => focusOut(event.relatedTarget)}
                >
                  <NotificationItem notification={notification} />
                </li>
              ))}
            </ul>
            {held.next_cursor !== null && (
              <div className="flex justify-center py-4">
                <Button
                  variant="ghost"
                  size="sm"
                  {...nextPage}
                  className="aria-disabled:cursor-default aria-disabled:text-disabled"
                >
                  {loadingMore ? t("common.loading") : t("common.load_more")}
                </Button>
              </div>
            )}
          </div>
        )
      }
    </ReadGate>
  );
});
