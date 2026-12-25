/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// components
import { LabelListItem } from "./label-list-item";
// types
import type { TLabelOperations } from "./root";

type TLabelList = {
  values: string[];
  labelOperations: TLabelOperations;
  disabled: boolean;
};

export const LabelList = observer(function LabelList(props: TLabelList) {
  const { values, labelOperations, disabled } = props;

  return (
    <>
      {values.map((labelId) => (
        <LabelListItem key={labelId} labelId={labelId} labelOperations={labelOperations} disabled={disabled} />
      ))}
    </>
  );
});
