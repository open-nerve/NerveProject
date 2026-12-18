import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible";
import { ChevronDown } from "lucide-react";
import type * as React from "react";

import {
  Collapsible as CollapsibleElement,
  CollapsibleHeader,
  CollapsiblePanel,
  CollapsiblePanelContent,
  CollapsibleTrigger,
  CollapsibleTriggerTitle,
  CollapsibleTriggerTrailing,
} from "../../elements/collapsible";
import { DisclosureIndicator } from "../../internal/disclosure-indicator";

export type CollapsibleProps = Omit<
  BaseCollapsible.Root.Props,
  "className" | "style" | "render"
> & {
  /**
   * Element to graft the styled frame onto instead of the default `div` — element form only, the
   * callback form's `state` isn't wired through the styled frame.
   */
  render?: React.ReactElement;
  /**
   * Element rendered before the label (inline-start), e.g. `<Icon icon={Folder} tint="secondary"
   * size="inherit" />`.
   */
  icon?: React.ReactNode;
  /** The button content that opens and closes the panel. */
  trigger: React.ReactNode;
  /**
   * Control rendered at the header's inline-end, as a sibling of the trigger — never inside it (the
   * trigger is a button; nested buttons are invalid). Typical content is an `IconButton`.
   * Independent of open state: clicking it does not toggle the panel. Root `disabled` does not
   * disable this control.
   */
  trailing?: React.ReactNode;
  /** The collapsible content region. */
  children: React.ReactNode;
  /**
   * Whether to show the rotating chevron indicator after the trigger label.
   *
   * @default true
   */
  indicator?: boolean;
  /** Keep the panel in the DOM while closed — Base UI's `Panel.keepMounted`. */
  keepMounted?: boolean;
  /** Reveal on the browser's find-in-page — Base UI's `Panel.hiddenUntilFound`. */
  hiddenUntilFound?: boolean;
};

/**
 * The ready-made collapsible: a single show/hide disclosure that wires the trigger and panel for
 * the 90% case. Pass `trigger` for the toggle button label and `children` for the body; optional
 * `icon` for a leading glyph and `trailing` for a header-end control (sibling of the trigger).
 * Forward `defaultOpen` (uncontrolled) or `open` + `onOpenChange` (controlled) to drive it. Set
 * `indicator={false}` to omit the rotating chevron from the trigger.
 */
export function Collapsible({
  icon,
  trigger,
  trailing,
  children,
  indicator = true,
  keepMounted,
  hiddenUntilFound,
  render,
  ...props
}: CollapsibleProps) {
  return (
    // Consumer `render` threads into the styled frame (behavior outer, styled part as the render
    // target, rule 1a) rather than replacing it.
    <BaseCollapsible.Root {...props} render={<CollapsibleElement render={render} />}>
      <CollapsibleHeader>
        <BaseCollapsible.Trigger render={<CollapsibleTrigger />}>
          {icon}
          <CollapsibleTriggerTitle>{trigger}</CollapsibleTriggerTitle>
          {indicator ? (
            <DisclosureIndicator motion="disclose" tint="secondary">
              <ChevronDown />
            </DisclosureIndicator>
          ) : null}
        </BaseCollapsible.Trigger>
        {trailing ? <CollapsibleTriggerTrailing>{trailing}</CollapsibleTriggerTrailing> : null}
      </CollapsibleHeader>
      <BaseCollapsible.Panel
        keepMounted={keepMounted}
        hiddenUntilFound={hiddenUntilFound}
        render={<CollapsiblePanel />}
      >
        <CollapsiblePanelContent>{children}</CollapsiblePanelContent>
      </BaseCollapsible.Panel>
    </BaseCollapsible.Root>
  );
}
