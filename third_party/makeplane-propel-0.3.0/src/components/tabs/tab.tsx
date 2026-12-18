import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import * as React from "react";

import {
  Tab as TabElement,
  TabUnderlineBar,
  TabUnderlineBarTrack,
  TabUnderlineLabel,
} from "../../elements/tabs";
import { TabsAppearanceContext } from "./tabs-context";

export type TabProps = Omit<BaseTabs.Tab.Props, "children" | "className" | "style"> & {
  /** Element rendered before the label (inline-start), e.g. `<Icon icon={Folder} />`. */
  icon?: React.ReactNode;
  /** Visible tab label. */
  label: string;
};

/**
 * The ready-made tab button: grafts the Base UI `Tabs.Tab` behavior onto the styled `elements/tabs`
 * tab (taking the set's `variant` from context, so you don't pass it) and lays out an optional
 * `icon` with the label. The `underline` variant additionally renders the sliding bar track beneath
 * the label.
 */
export function Tab({ icon, label, ...props }: TabProps) {
  const variant = React.useContext(TabsAppearanceContext);

  if (variant === "underline") {
    return (
      <BaseTabs.Tab render={<TabElement variant={variant} />} {...props}>
        <TabUnderlineLabel>
          {icon}
          {label}
        </TabUnderlineLabel>
        <TabUnderlineBarTrack>
          <TabUnderlineBar />
        </TabUnderlineBarTrack>
      </BaseTabs.Tab>
    );
  }

  return (
    <BaseTabs.Tab render={<TabElement variant={variant} />} {...props}>
      {icon}
      {label}
    </BaseTabs.Tab>
  );
}
