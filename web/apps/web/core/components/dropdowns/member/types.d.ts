import type { ComponentType, SVGProps } from "react";
import type { TDropdownArrowProps } from "../buttons";
import type { TPropertySelectProps } from "../property-select";
import type { TDropdownProps } from "../types";

export type MemberDropdownProps = TDropdownProps &
  TDropdownArrowProps &
  Pick<TPropertySelectProps, "busy" | "describedBy" | "invalid" | "onClose"> & {
    /** The members whose pick, of several, is on its way: each waits, and no other does. */
    changing?: ReadonlySet<string>;
    /** What it shows where the member's picture would be, no one picked. */
    icon?: ComponentType<SVGProps<SVGSVGElement>>;
    optionsClassName?: string;
    tooltipContent?: string;
    showUserDetails?: boolean;
  } & (
    | {
        multiple: false;
        onChange: (val: string | null) => void;
        value: string | null;
      }
    | {
        multiple: true;
        onChange: (val: string[]) => void;
        value: string[];
      }
  );
