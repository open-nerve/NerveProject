/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { ArrowNarrowRightOutline } from "@makeplane/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { useTranslation } from "@nerve/i18n";
import { usePlatformOS } from "@/hooks/use-platform-os";

/** The room EmbedClose is left by a header under it, 52 px high, and, where there is none, above what is shown. */
export const BESIDE_EMBED_CLOSE = "pl-12";
export const UNDER_EMBED_CLOSE = "pt-[52px]";

/**
 * The Close of a page's preview, over its top left corner, whatever it embeds there: a work item's peek, an intake's
 * detail, or why there is neither. They draw none of their own, so that it is one button all along.
 */
export function EmbedClose({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { isMobile } = usePlatformOS();
  return (
    <div className="absolute top-[18px] left-4 z-20 flex">
      <Tooltip label={t("close")} disabled={isMobile}>
        <button type="button" aria-label={t("close")} onClick={onClose}>
          <ArrowNarrowRightOutline className="size-4 text-tertiary hover:text-secondary" />
        </button>
      </Tooltip>
    </div>
  );
}
