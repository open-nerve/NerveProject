/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { useTranslation } from "@nerve/i18n";
import type { ICustomSearchSelectOption } from "@nerve/types";
import { CustomSearchSelect } from "@nerve/ui";
import { cn } from "@nerve/utils";
// hooks
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import type { TDropdownProps } from "./types";

/** What a property's dropdown takes of its caller for its list: how it stands in the page and in a form. */
export type TPropertySelectProps = Pick<
  TDropdownProps,
  "buttonContainerClassName" | "className" | "disabled" | "placement" | "tabIndex"
> & {
  /** A change made by it is on its way: it takes no other until that is over, and keeps the focus. */
  busy?: boolean;
  /** As one of a form's fields: whether nerve refused its value (its button is aria-invalid). */
  invalid?: boolean;
  /** As one of a form's fields: the id of the message under it, which describes its button. */
  describedBy?: string;
  /** The row's work item, for a dropdown each row of a list has: its button's name ends with it. */
  issueName?: string;
  /** Whether what the list offers is still being read, for the first time. */
  isInitializing?: boolean;
  /** In place of the options, why there are none: that they are being read again, or could not be. */
  readStatus?: ReactNode;
  /** Called as the list closes (a pick, Escape, a click outside): a table's cell takes the focus back. */
  onClose?: () => void;
  onDropdownOpen?: () => void;
};

type Props = TPropertySelectProps & {
  /** The property, which its button's name starts with; none where content says it. */
  label?: string;
  /** What its button shows. */
  content: ReactNode;
  /** The value as the button's name says it, where content shows none of it (an icon alone). */
  spokenValue?: ReactNode;
  /** None until they are read. */
  options: ICustomSearchSelectOption[] | undefined;
  optionsClassName?: string;
} & (
    | { multiple?: false; value: string | null; onChange: (value: string) => void }
    | { multiple: true; value: string[]; onChange: (values: string[]) => void }
  );

/**
 * The searchable list a work item's property is picked from, one for them all: its one native button, whose content is
 * presentation (DropdownButton), named by the property and its value.
 */
export function PropertySelect(props: Props) {
  const {
    buttonContainerClassName,
    className,
    content,
    isInitializing,
    issueName,
    label,
    onDropdownOpen,
    options,
    optionsClassName,
    readStatus,
    spokenValue,
    ...select
  } = props;
  const { t } = useTranslation();
  const { isMobile } = usePlatformOS();

  return (
    <CustomSearchSelect
      {...select}
      options={isInitializing ? undefined : readStatus ? [] : options}
      footerOption={readStatus}
      onOpen={onDropdownOpen}
      customButton={
        <>
          {label && <span className="sr-only">{label}: </span>}
          {content}
          {spokenValue && <span className="sr-only">{spokenValue}</span>}
          {issueName && <span className="sr-only">, {issueName}</span>}
        </>
      }
      customButtonClassName={cn("group h-full max-w-full hover:bg-transparent", buttonContainerClassName)}
      className={cn("h-full shrink", className)}
      optionsClassName={cn("w-48", optionsClassName)}
      searchPlaceholder={t("common.search.label")}
      noResultsMessage={readStatus ? "" : t("no_matching_results")}
      loadingMessage={t("common.loading")}
      // on a phone the search takes no focus as the list opens: the keyboard would cover the list
      focusSearchOnOpen={!isMobile}
      // the list keeps 12 pixels inside the window
      popperModifiers={[{ name: "preventOverflow", options: { padding: 12 } }]}
    />
  );
}
