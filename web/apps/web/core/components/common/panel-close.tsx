/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { ChevronRightOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";

/** A cycle's and a module's, as each has always looked: the room over it, the button and its icon. */
const LOOKS = {
  cycle: { row: "pt-2", button: "-m-0.5 size-6", icon: "size-4" },
  module: { row: "pt-5", button: "size-5", icon: "size-3" },
};

type Props = {
  of: keyof typeof LOOKS;
  onClose: () => void;
};

/**
 * The Close of a cycle's or a module's panel (PageWithPanel), first in it and in sight as the rest scrolls. The panel
 * draws it, not what is in it, which comes and goes as it is read: so that it is one button all along, and a press begun
 * on it is not lost.
 */
export function PanelClose({ of, onClose }: Props) {
  const { t } = useTranslation();
  const { row, button, icon } = LOOKS[of];
  return (
    <div className={cn("sticky top-0 z-10 flex flex-shrink-0 items-center bg-surface-1 pb-1.5", row)}>
      <button
        type="button"
        aria-label={t("close")}
        className={cn("flex items-center justify-center rounded-full bg-layer-3 hover:bg-layer-3-hover", button)}
        onClick={onClose}
      >
        <ChevronRightOutline className={cn("text-secondary", icon)} aria-hidden="true" />
      </button>
    </div>
  );
}
