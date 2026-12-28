/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

type Props = {
  title: string;
  /** The picture's address. */
  assetPath: string;
};

/** What a card or a dialog says while it has nothing to show, under a picture of its own. */
export function SimpleEmptyState({ title, assetPath }: Props) {
  return (
    <div className="flex flex-col items-center gap-2.5 text-center">
      <div className="size-24">
        <img src={assetPath} alt={title} className="h-full w-full object-contain" />
      </div>
      <h3 className="text-13 font-medium whitespace-pre-line text-placeholder">{title}</h3>
    </div>
  );
}
