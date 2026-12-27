/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { Button } from "@nerve/propel/button";

type Props = {
  title: string;
  description?: ReactNode;
  /** The picture's address. */
  image: string;
  /** The way on from here: the list the page would be of. */
  primaryButton: { text: string; onClick: () => void };
};

/** What a page shows in place of the one its address asks for: gone, not the caller's to see, or not read. */
export function NotFoundState({ title, description, image, primaryButton }: Props) {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="flex w-full flex-col items-center text-center">
        <img src={image} className="w-52 object-contain sm:w-60" alt="" />
        <h6 className="mt-6 mb-3 text-18 font-semibold sm:mt-8">{title}</h6>
        {description && <p className="mb-7 px-5 text-tertiary sm:mb-8">{description}</p>}
        <Button variant="primary" onClick={primaryButton.onClick}>
          {primaryButton.text}
        </Button>
      </div>
    </div>
  );
}
