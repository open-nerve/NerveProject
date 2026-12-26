/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Button } from "@nerve/propel/button";
import { CloseOutline, LabelsFilled } from "@makeplane/propel/icons";
// types
import { useLabel } from "@/hooks/store/use-label";
import type { TLabelOperations } from "./root";

type TLabelListItem = {
  labelId: string;
  labelOperations: TLabelOperations;
  disabled: boolean;
};

export const LabelListItem = observer(function LabelListItem(props: TLabelListItem) {
  const { labelId, labelOperations, disabled } = props;
  // hooks
  const { getLabelById } = useLabel();

  const label = getLabelById(labelId);
  const busy = labelOperations.changing.has(labelId);

  if (!label) return <></>;
  return (
    <Button
      variant="tertiary"
      size="sm"
      key={labelId}
      className={busy ? "cursor-progress" : undefined}
      onClick={() => void labelOperations.change(labelId, false).catch(() => undefined)}
      disabled={disabled}
      aria-busy={busy}
      aria-disabled={busy || undefined}
    >
      <LabelsFilled className="size-3" color={label.color ?? "#000000"} />
      <span className="text-body-xs-regular">{label.name}</span>
      {!disabled && <CloseOutline className="h-2.5 w-2.5 transition-all group-hover:text-danger-primary" />}
    </Button>
  );
});
