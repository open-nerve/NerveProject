/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { AlignCenterOutline, AlignLeftOutline, AlignRightOutline } from "@makeplane/propel/icons";
import type { ComponentType, SVGProps } from "react";
// nerve imports
import { cn } from "@nerve/utils";
// local imports
import { ECustomImageAttributeNames, ECustomImageStatus } from "./types";
import type { TCustomImageAlignment, Pixel, TCustomImageAttributes } from "./types";

export const DEFAULT_CUSTOM_IMAGE_ATTRIBUTES: TCustomImageAttributes = {
  [ECustomImageAttributeNames.SOURCE]: null,
  [ECustomImageAttributeNames.ID]: null,
  [ECustomImageAttributeNames.WIDTH]: "35%",
  [ECustomImageAttributeNames.HEIGHT]: "auto",
  [ECustomImageAttributeNames.ASPECT_RATIO]: null,
  [ECustomImageAttributeNames.ALIGNMENT]: "left",
  [ECustomImageAttributeNames.STATUS]: ECustomImageStatus.PENDING,
};

export const ensurePixelString = <TDefault>(
  value: Pixel | TDefault | number | undefined | null,
  defaultValue?: TDefault
) => {
  if (!value || value === defaultValue) {
    return defaultValue;
  }

  if (typeof value === "number") {
    return `${value}px` satisfies Pixel;
  }

  return value;
};

const toPixels = (value: unknown) => (/^\d+(\.\d+)?(px)?$/.test(String(value)) ? parseFloat(String(value)) : 0);

/** The highest that an image is taken to be, in its widths. Anybody may say so of an image, to have a page without an end. */
const MAX_RATIO = 50;

/** The size that an image has before it is loaded, if its attributes say how wide and how high it is. */
export const getKnownImageSize = ({ width, height, aspectRatio }: TCustomImageAttributes) => {
  const pixels = toPixels(width);
  const ratio = Number(aspectRatio) || pixels / toPixels(height);
  return pixels && ratio >= 1 / MAX_RATIO && Number.isFinite(ratio)
    ? { width: `${pixels}px` satisfies Pixel, aspectRatio: ratio }
    : undefined;
};

export const getImageFrameClass = (alignment: TCustomImageAlignment | null) =>
  cn("w-fit max-w-full", {
    "ml-[50%] -translate-x-1/2": alignment === "center",
    "ml-[100%] -translate-x-full": alignment === "right",
  });

/** The place of an image that is not there yet, which is as high as the image. */
export const IMAGE_PLACE_CLASS = "relative inline-block max-w-full overflow-hidden";

export const IMAGE_ALIGNMENT_OPTIONS: {
  i18n_label: string;
  value: TCustomImageAlignment;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  {
    i18n_label: "editor.image.left",
    value: "left",
    icon: AlignLeftOutline,
  },
  {
    i18n_label: "editor.image.center",
    value: "center",
    icon: AlignCenterOutline,
  },
  {
    i18n_label: "editor.image.right",
    value: "right",
    icon: AlignRightOutline,
  },
];
