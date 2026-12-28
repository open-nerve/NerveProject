/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
// nerve imports
import type { IFilterOption, TFilterValue } from "@nerve/types";
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
// components
import { RetryRead } from "@/components/common/retry-read";
// hooks
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
// lib
import { failureOf } from "@/lib/page-read";
// local imports
import { COMMON_FILTER_ITEM_BORDER_CLASSNAME } from "../../shared";

type FilterOptionsErrorProps = { error: unknown; retry: () => void; disabled?: boolean };

/** Why the options of a filter's value could not be read, beside the value, and a retry, which gives that the focus. */
export function FilterOptionsError({ error, retry, disabled }: FilterOptionsErrorProps) {
  const { t } = useTranslation();
  const message = useRefusalMessage();
  const alert = useRef<HTMLDivElement>(null);
  const again = failureOf([{ error, mutate: async () => retry() }])?.retry;
  const toValue = () => {
    const value = alert.current?.previousElementSibling?.querySelector("button");
    return () => value;
  };
  return (
    <div ref={alert} role="alert" className="flex items-center gap-1 px-2 text-11 text-danger-primary">
      <span>{t("common.filter_options.load_failed")}</span> <span>{message(error)}</span>
      {again && !disabled && <RetryRead onRetry={again} onward={toValue} />}
    </div>
  );
}

export const getFormattedOptions = <V extends TFilterValue>(options: IFilterOption<V>[]) =>
  options.map((option) => ({
    value: option.value,
    content: (
      <div className="flex items-center gap-2 transition-all duration-200 ease-in-out">
        {option.icon && (
          <span className={cn("transition-transform duration-200", option.iconClassName)}>{option.icon}</span>
        )}
        <span>{option.label}</span>
      </div>
    ),
    query: option.label.toLowerCase(),
    disabled: option.disabled,
    tooltip: option.description,
  }));

export const getCommonCustomSearchSelectProps = (isDisabled?: boolean) => ({
  customButtonClassName: cn(
    // only the colours ease: the keyboard's ring (the select's, inside its edge) is drawn at once, not grown in from
    // outside the condition's box, which would cut it meanwhile
    "h-full w-full px-2 text-13 font-regular transition-colors duration-300 ease-in-out",
    !isDisabled && COMMON_FILTER_ITEM_BORDER_CLASSNAME,
    isDisabled && "hover:bg-surface-1"
  ),
  optionsClassName: "w-56",
  maxHeight: "md" as const,
});
