/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";
import { Tooltip as BaseTooltip } from "@base-ui-components/react/tooltip";
import type { TPlacement } from "../utils/placement";
import { convertPlacementToSideAndAlign } from "../utils/placement";

type ITooltipProps = {
  tooltipContent?: React.ReactNode;
  position?: TPlacement;
  // React 19 defaults ReactElement's props to `unknown`; Base UI's `render` prop
  // needs a named props shape to accept the element.
  children: React.ReactElement<Record<string, unknown>>;
  disabled?: boolean;
};

export function Tooltip(props: ITooltipProps) {
  const { tooltipContent, position = "top", children, disabled = false } = props;
  const tooltipId = React.useId();
  const { side, align } = convertPlacementToSideAndAlign(position);

  return (
    <BaseTooltip.Provider>
      <BaseTooltip.Root delay={200} disabled={disabled}>
        <BaseTooltip.Trigger
          render={React.cloneElement(children, {
            "aria-describedby": [children.props["aria-describedby"], tooltipId].filter(Boolean).join(" "),
          })}
        />
        <BaseTooltip.Portal>
          <BaseTooltip.Positioner
            className="z-50 max-w-xs gap-1 overflow-hidden rounded-lg border border-subtle-1 bg-layer-2 px-2 py-1.5 break-words shadow-overlay-200"
            side={side}
            sideOffset={10}
            align={align}
          >
            <BaseTooltip.Popup id={tooltipId} role="tooltip">
              {tooltipContent && <div className="text-caption-sm-regular text-secondary">{tooltipContent}</div>}
            </BaseTooltip.Popup>
          </BaseTooltip.Positioner>
        </BaseTooltip.Portal>
      </BaseTooltip.Root>
    </BaseTooltip.Provider>
  );
}
