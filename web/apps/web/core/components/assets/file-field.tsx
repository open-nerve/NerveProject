/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentProps } from "react";
import { getButtonStyling } from "@nerve/propel/button";
import { cn } from "@nerve/utils";

type Props = Omit<ComponentProps<"input">, "type" | "className" | "id"> & { id: string; label: string };

/**
 * A field for a file, shown as a button that says label. The browser's own shows words of its own, in the browser's
 * language: it lies over the button unseen, and stays what is pressed, focused and named.
 */
export function FileField({ id, label, ...input }: Props) {
  return (
    <div className="relative w-fit max-w-full">
      <input
        {...input}
        id={id}
        type="file"
        className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <label
        htmlFor={id}
        className={cn(
          getButtonStyling("secondary", "lg"),
          "max-w-full peer-hover:bg-layer-2-hover peer-focus-visible:outline-2 peer-focus-visible:outline-accent-strong peer-disabled:border-subtle-1 peer-disabled:bg-layer-transparent peer-disabled:text-disabled"
        )}
      >
        <span className="truncate">{label}</span>
      </label>
    </div>
  );
}
