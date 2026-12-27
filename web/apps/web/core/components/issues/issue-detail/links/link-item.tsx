/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";

import { useTranslation } from "@nerve/i18n";
import { CopyOutline, DeleteOutline, EditOutline, LinkOutline } from "@makeplane/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
// ui
import { CustomMenu } from "@nerve/ui";
import { calculateTimeAgo } from "@nerve/utils";
// hooks
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
import { usePlatformOS } from "@/hooks/use-platform-os";
import { useCopyLink } from "@/hooks/use-copy-link";
import type { TLinkOperations } from "./types";

type TIssueLinkItem = {
  issueId: string;
  linkId: string;
  linkOperations: Pick<TLinkOperations, "remove">;
  isNotAllowed: boolean;
};

export const IssueLinkItem = observer(function IssueLinkItem(props: TIssueLinkItem) {
  // props
  const { issueId, linkId, linkOperations, isNotAllowed } = props;
  // hooks
  const { t, language } = useTranslation();
  const copyLink = useCopyLink();
  const {
    link: { getLinkById },
  } = useIssueDetail();
  const { setIssueLinkData, toggleIssueLinkModal: toggleIssueLinkModalStore } = useIssueDetailModals();
  const { isMobile } = usePlatformOS();
  const linkDetail = getLinkById(issueId, linkId);
  if (!linkDetail) return <></>;

  // favicon_url records the crawl source; only the server's embedded image belongs in browser requests.
  const faviconUrl = linkDetail.metadata.favicon?.startsWith("data:image/") ? linkDetail.metadata.favicon : undefined;
  const linkTitle = linkDetail.metadata.title;

  const toggleIssueLinkModal = (modalToggle: boolean) => {
    toggleIssueLinkModalStore(modalToggle);
    setIssueLinkData(linkDetail);
  };
  return (
    <>
      <div
        key={linkId}
        className="group 3xl:col-span-2 col-span-12 flex h-10 flex-shrink-0 items-center justify-between gap-3 rounded-sm border-[0.5px] border-subtle bg-surface-2 px-3 hover:bg-layer-1 lg:col-span-6 xl:col-span-4 2xl:col-span-3"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {faviconUrl ? (
            <img src={faviconUrl} alt="" className="size-4 flex-shrink-0" />
          ) : (
            <LinkOutline className="size-4 flex-shrink-0 text-tertiary group-hover:text-primary" />
          )}
          <Tooltip label={linkDetail.url} layout="stacked" disabled={isMobile}>
            <a
              href={linkDetail.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-0 flex-1 cursor-pointer items-center text-body-xs-regular"
            >
              <span className="w-0 flex-1 truncate">
                {linkDetail.title && linkDetail.title !== "" ? linkDetail.title : linkDetail.url}
                {linkTitle && linkTitle !== "" && (
                  <span className="text-caption-sm-regular text-placeholder"> {linkTitle}</span>
                )}
              </span>
            </a>
          </Tooltip>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          <p className="group-hover-text-secondary p-1 align-bottom text-caption-sm-regular leading-5 text-placeholder">
            {calculateTimeAgo(linkDetail.created_at, language)}
          </p>
          <button
            type="button"
            aria-label={`${t("common.actions.copy_link")}: ${linkDetail.title || linkDetail.url}`}
            onClick={() => copyLink(linkDetail.url, t("common.link_copied_to_clipboard"))}
            className="relative grid cursor-pointer place-items-center rounded-sm p-1 text-placeholder group-hover:text-secondary hover:bg-layer-1 focus-visible:outline-2 focus-visible:outline-accent-strong"
          >
            <CopyOutline className="h-3.5 w-3.5 stroke-[1.5]" />
          </button>
          <CustomMenu
            ellipsis
            ariaLabel={t("common.item_options", { name: linkDetail.title || linkDetail.url })}
            buttonClassName="text-placeholder group-hover:text-secondary"
            placement="bottom-end"
            closeOnSelect
            disabled={isNotAllowed}
          >
            <CustomMenu.MenuItem
              className="flex items-center gap-2"
              onClick={() => {
                toggleIssueLinkModal(true);
              }}
            >
              <EditOutline className="h-3 w-3 stroke-[1.5] text-secondary" />
              {t("common.actions.edit")}
            </CustomMenu.MenuItem>
            <CustomMenu.MenuItem
              className="flex items-center gap-2"
              onClick={() => {
                linkOperations.remove(linkDetail.id);
              }}
            >
              <DeleteOutline className="h-3 w-3" />
              {t("common.actions.delete")}
            </CustomMenu.MenuItem>
          </CustomMenu>
        </div>
      </div>
    </>
  );
});
