/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentProps, MouseEvent } from "react";
import { ControlLink } from "@nerve/ui";
import { cn } from "@nerve/utils";

/**
 * The link of a row, or of a card, that has controls too. It holds the title alone, which is its name, and takes the
 * clicks of the whole row by a layer over it (the utility row-link), as large as the nearest positioned element around
 * the link: the row, which is `relative` and says so (`data-linked-row`), with nothing positioned between the two. What
 * of the row is to be pressed or hovered by itself, the title among it, is positioned too and comes after the layer in
 * the document; all else stays under it. The stories' pages are watched for both (e2e/fixtures/document-faults.ts).
 */
export function RowLink({ className, ...rest }: ComponentProps<typeof ControlLink>) {
  return <ControlLink data-row-link className={cn("row-link", className)} {...rest} />;
}

/**
 * A click on what lies over a row's link only to say something of itself as it is hovered: the link's, as if it were
 * not there. For its onClick and its onAuxClick.
 */
export function clickRowLink({ currentTarget, nativeEvent }: MouseEvent<HTMLElement>) {
  const link = currentTarget.closest("[data-linked-row]")?.querySelector<HTMLAnchorElement>("[data-row-link]");
  if (!link) return;
  if (nativeEvent.button === 1) window.open(link.href, link.target, "noopener,noreferrer");
  else if (nativeEvent.type === "click") link.dispatchEvent(new window.MouseEvent("click", nativeEvent));
}
