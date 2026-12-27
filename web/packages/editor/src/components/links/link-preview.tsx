/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { ComponentType, SVGProps } from "react";
import { CopyOutline, EditOutline, GlobeOutline, UnlinkOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// oxlint-disable-next-line no-restricted-imports -- to retire: another look than the app's tooltip
import { Tooltip } from "@nerve/propel/tooltip";
import { copyTextToClipboard } from "@nerve/utils";
// components
import type { LinkViewProps, LinkViews } from "@/components/links";

type ActionProps = { icon: ComponentType<SVGProps<SVGSVGElement>>; label: string; onClick: () => void };

function LinkAction({ icon: Icon, label, onClick }: ActionProps) {
  return (
    <Tooltip tooltipContent={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className="cursor-pointer transition-colors hover:text-primary"
      >
        <Icon width={14} height={14} className="inline-block" />
      </button>
    </Tooltip>
  );
}

export function LinkPreview({
  viewProps,
  switchView,
}: {
  viewProps: LinkViewProps;
  switchView: (view: LinkViews) => void;
}) {
  const { editor, from, to, url } = viewProps;
  const { t } = useTranslation();
  const [copyFailed, setCopyFailed] = useState(false);

  const removeLink = () => {
    editor.view.dispatch(editor.state.tr.removeMark(from, to, editor.schema.marks.link));
    viewProps.closeLinkView();
  };

  const copyLinkToClipboard = async () => {
    setCopyFailed(false);
    try {
      await copyTextToClipboard(url);
      viewProps.closeLinkView();
    } catch {
      // the browser did not let the page write the clipboard
      setCopyFailed(true);
    }
  };

  return (
    <div
      className="absolute top-0 left-0 max-w-max translate-y-1"
      style={{
        transition: "all 0.2s cubic-bezier(.55, .085, .68, .53)",
      }}
    >
      <div className="shadow-md flex items-center gap-3 rounded-sm border-2 border-subtle bg-layer-1 p-2 text-11 text-tertiary">
        <GlobeOutline width={14} height={14} className="inline-block" />
        <p>{url?.length > 40 ? url.slice(0, 40) + "..." : url}</p>
        <div className="flex gap-2">
          <LinkAction
            icon={CopyOutline}
            label={t("common.actions.copy_link")}
            onClick={() => void copyLinkToClipboard()}
          />
          {editor.isEditable && (
            <>
              <LinkAction icon={EditOutline} label={t("editor.link.edit")} onClick={() => switchView("LinkEditView")} />
              <LinkAction icon={UnlinkOutline} label={t("editor.link.remove")} onClick={removeLink} />
            </>
          )}
        </div>
        {copyFailed && <span role="alert">{t("editor.link.copy_failed")}</span>}
      </div>
    </div>
  );
}
