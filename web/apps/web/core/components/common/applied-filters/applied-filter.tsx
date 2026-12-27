/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { CloseOutline } from "@makeplane/propel/icons";
import { cn } from "@nerve/utils";

type Props = {
  /** What it is called, in the page's language. */
  name: string;
  icon?: ReactNode;
  onRemove: () => void;
  /** Its ground and color, where they are not every list's. */
  className?: string;
  /** The name's own look: it keeps its case, unless said, in a bar that capitalizes. */
  nameClassName?: string;
};

/** A value a list is filtered by, with the button that takes it off. */
export function AppliedFilter({ name, icon, onRemove, className, nameClassName = "normal-case" }: Props) {
  const { t } = useTranslation();

  return (
    <div className={cn("flex items-center gap-1 rounded-sm bg-layer-1 px-1.5 py-1 text-11", className)}>
      {icon}
      <span className={nameClassName}>{name}</span>
      <button
        type="button"
        className="grid place-items-center text-tertiary hover:text-secondary"
        aria-label={t("common.remove_item", { name })}
        onClick={onRemove}
      >
        <CloseOutline height={10} width={10} aria-hidden="true" />
      </button>
    </div>
  );
}
