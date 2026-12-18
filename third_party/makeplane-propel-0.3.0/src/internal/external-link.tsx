import { ArrowUpRight } from "lucide-react";
import type * as React from "react";

export type ExternalLinkProps = {
  external: boolean;
  target: React.ComponentPropsWithoutRef<"a">["target"];
  rel: React.ComponentPropsWithoutRef<"a">["rel"];
  trailing: React.ReactElement | undefined;
};

/**
 * Resolves the three things a menu link-item's `external` flag sets together: `target="_blank"`,
 * `rel="noreferrer noopener"`, and a trailing arrow — shared by `MenuLinkItem` and
 * `ContextMenuLinkItem` so the `rel` security default lives in one place. The caller's own
 * `target`/ `rel` wins over `external`'s default; a supplied `trailing` wins over the arrow, since
 * it owns the end slot.
 */
export function resolveExternalLinkProps({ external, target, rel, trailing }: ExternalLinkProps): {
  target: React.ComponentPropsWithoutRef<"a">["target"];
  rel: React.ComponentPropsWithoutRef<"a">["rel"];
  end: React.ReactElement | undefined;
} {
  return {
    target: target ?? (external ? "_blank" : undefined),
    rel: rel ?? (external ? "noreferrer noopener" : undefined),
    end: trailing ?? (external ? <ArrowUpRight aria-hidden /> : undefined),
  };
}
