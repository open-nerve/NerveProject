/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Link } from "react-router";
import { cn } from "@nerve/utils";

// ============================================================================
// TYPES
// ============================================================================

/** What a menu's button shows: the menu names the button itself (CustomMenu's ariaLabel). */
interface AppSidebarButtonData {
  icon?: React.ReactNode;
  isActive?: boolean;
}

interface AppSidebarLinkData extends AppSidebarButtonData {
  href?: string;
  /** The link's name, where its icon alone says nothing. */
  label?: string;
}

/**
 * What a wrapper gives the link it wraps: a tooltip's trigger (Base UI's, which Propel's Tooltip renders its child as)
 * merges its ref and its handlers (focus, blur, pointer) into it, so that the tooltip opens on hover and focus. The
 * link's own address, name and look are the item's.
 */
type AppSidebarLinkWrapperProps = Omit<
  React.ComponentPropsWithRef<"a">,
  "href" | "aria-label" | "className" | "children"
>;

/**
 * An item: a link, which takes what a wrapper gives it, or what a menu's button shows, which takes nothing more: the
 * menu draws it in the button it opens by, and a wrapper's props would be lost on it.
 */
type AppSidebarItemProps =
  | ({ variant?: "link"; item?: AppSidebarLinkData } & AppSidebarLinkWrapperProps)
  | { variant: "button"; item?: AppSidebarButtonData };

interface AppSidebarItemIconProps {
  icon?: React.ReactNode;
  highlight?: boolean;
}

interface AppSidebarLinkItemProps extends AppSidebarLinkWrapperProps {
  href?: string;
  label?: string;
  children: React.ReactNode;
}

// ============================================================================
// STYLES
// ============================================================================

const styles = {
  base: "group flex flex-col gap-0.5 items-center justify-center text-tertiary",
  icon: "flex items-center justify-center gap-2 size-8 rounded-md text-tertiary",
  iconActive: "bg-layer-transparent-selected text-secondary !text-icon-primary",
  iconInactive: "group-hover:text-icon-secondary group-hover:bg-layer-transparent-hover !text-icon-tertiary",
} as const;

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

function AppSidebarItemIcon({ icon, highlight }: AppSidebarItemIconProps) {
  if (!icon) return null;

  return (
    <div
      className={cn(styles.icon, {
        [styles.iconActive]: highlight,
        [styles.iconInactive]: !highlight,
      })}
    >
      {icon}
    </div>
  );
}

function AppSidebarLinkItem({ href, label, children, ...wrapper }: AppSidebarLinkItemProps) {
  if (!href) return null;

  return (
    <Link {...wrapper} to={href} aria-label={label} className={styles.base}>
      {children}
    </Link>
  );
}

function AppSidebarItem(props: AppSidebarItemProps) {
  if (!props.item) return null;

  const { icon, isActive } = props.item;

  const commonItems = <AppSidebarItemIcon icon={icon} highlight={isActive} />;

  if (props.variant === "button") return <span className={styles.base}>{commonItems}</span>;

  const { variant: _variant, item, ...wrapper } = props;
  const { href, label } = item;
  return (
    <AppSidebarLinkItem {...wrapper} href={href} label={label}>
      {commonItems}
    </AppSidebarLinkItem>
  );
}

export { AppSidebarItem };
