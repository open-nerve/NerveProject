/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";
import { useForm, type DefaultValues, type FieldValues, type KeepStateOptions } from "react-hook-form";
// lib
import { changedFields, isEmptyChange } from "@/lib/changed-fields";

/** A field refused has its reason still, and is checked as it is typed in, as one is once the form has been sent. */
const REFUSALS: KeepStateOptions = { keepErrors: true, keepIsSubmitted: true };

/**
 * A form of settings that sends the fields changed alone (changedFields of opened and its values), and so shows what the
 * store holds (held) as it changes: a value someone else has changed since would else stand there, neither sent nor
 * true. A field changed here stays as it was left, with the reason under it while it was refused. What comes while a
 * submission is out waits for the end of it, which calls follow with nerve's answer and what was sent.
 */
export function useFollowingForm<T extends FieldValues>(held: T) {
  const [opened, setOpened] = useState(held);
  const form = useForm<T>({ defaultValues: held as DefaultValues<T>, shouldFocusError: false });
  const {
    getValues,
    reset,
    formState: { isSubmitting },
  } = form;
  /** The form opens anew with next, but for the fields changed since it held since; keep is what else of it stays. */
  const follow = useCallback(
    (next: T, since: T, keep?: KeepStateOptions) => {
      const changed = changedFields(since, getValues());
      setOpened(next);
      reset({ ...next, ...changed }, keep);
    },
    [getValues, reset]
  );
  useEffect(() => {
    if (!isSubmitting && !isEmptyChange(changedFields(opened, held))) follow(held, opened, REFUSALS);
  }, [held, opened, follow, isSubmitting]);
  return { form, opened, follow };
}
