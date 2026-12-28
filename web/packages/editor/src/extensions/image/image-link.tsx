/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { DOMOutputSpec } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/core";
import type { ReactNode } from "react";
// extensions
import { LINK_ATTRIBUTES } from "@/extensions/custom-link";
// helpers
import { isStorableHref } from "@/helpers/link-url";

/**
 * The address of the link that an image is in. An image is a block here, and what holds the blocks lets no mark be on
 * them, as the link of a text is one: the image has the address itself.
 */
export const imageLink = {
  default: null,
  rendered: false,
  parseHTML: (image: HTMLElement) => image.closest("a[href]")?.getAttribute("href") ?? null,
};

type Address = string | null | undefined;

const linkTo = (href: Address) => (href && isStorableHref(href) ? { ...LINK_ATTRIBUTES, href } : undefined);

/** An image, or what is said in its place, as HTML in its link. */
export const inItsLink = (image: DOMOutputSpec, href: Address): DOMOutputSpec => {
  const link = linkTo(href);
  return link ? ["a", link, image] : image;
};

/**
 * The link around an image that the editor draws. Where the image can be selected, to be changed, it is no link to the
 * browser: that would take the focus from the editor, and with it the keys that delete the image. The editor opens it at
 * a click there with a key held (clickHandler). `says` is what an image shows that has no text beside it.
 */
export function ImageLink({
  editor,
  href,
  says,
  children,
}: {
  editor: Editor;
  href: Address;
  says?: string | null;
  children: ReactNode;
}) {
  const link = linkTo(href);
  if (!link) return children;
  if (editor.isEditable) return <span data-href={link.href}>{children}</span>;
  const { class: className, ...rest } = link;
  return (
    <a className={className} aria-label={says === undefined ? undefined : says || link.href} {...rest}>
      {children}
    </a>
  );
}
