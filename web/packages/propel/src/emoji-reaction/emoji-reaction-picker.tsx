/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, type ReactNode } from "react";
import { EmojiRoot } from "../emoji-icon-picker/emoji/emoji";
import { emojiToString } from "../emoji-icon-picker/helper";
import { Popover } from "../popover";
import { cn } from "@nerve/utils";
import type { TPlacement } from "../utils/placement";

interface EmojiReactionPickerProps {
  isOpen: boolean;
  handleToggle: (value: boolean) => void;
  buttonClassName?: string;
  label: ReactNode;
  onChange: (emoji: string) => void;
  placement?: TPlacement;
}

export function EmojiReactionPicker(props: EmojiReactionPickerProps) {
  const { isOpen, handleToggle, buttonClassName, label, onChange, placement = "bottom-start" } = props;

  const handleEmojiChange = useCallback(
    (value: string) => {
      onChange(emojiToString(value));
      handleToggle(false);
    },
    [onChange, handleToggle]
  );

  return (
    <Popover open={isOpen} onOpenChange={handleToggle}>
      <Popover.Button className={cn("outline-none", buttonClassName)}>{label}</Popover.Button>
      <Popover.Panel
        positionerClassName="z-50"
        className="w-80 overflow-hidden rounded-md border-[0.5px] border-strong bg-surface-1"
        placement={placement}
        sideOffset={8}
        data-prevent-outside-click="true"
      >
        <div className="h-80 overflow-hidden overflow-y-auto">
          <EmojiRoot onChange={handleEmojiChange} />
        </div>
      </Popover.Panel>
    </Popover>
  );
}
