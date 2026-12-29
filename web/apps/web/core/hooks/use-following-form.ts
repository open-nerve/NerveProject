/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { isEqual, omit, pickBy } from "lodash-es";
import { useForm, type DefaultValues, type FieldValues, type KeepStateOptions } from "react-hook-form";
// lib
import { changedFields, isEmptyChange } from "@/lib/changed-fields";

/** A field refused has its reason still, and is checked as it is typed in, as one is once the form has been sent. */
const REFUSALS: KeepStateOptions = { keepErrors: true, keepIsSubmitted: true };

/**
 * A form of settings that sends the fields changed alone (changedFields of opened and its values), and so shows what
 * the store holds (held) as it changes: a value someone else has changed since would else stand there, neither sent nor
 * true. A field changed here stays as it was left, with the reason under it while it was refused; so does one that
 * someone else has since changed to the very same, though there is nothing of it to send, until it is sent. What comes
 * while a submission is out waits for the end of it, which calls follow with nerve's answer and what was sent.
 */
export function useFollowingForm<T extends FieldValues>(held: T) {
  const [opened, setOpened] = useState(held);
  const form = useForm<T>({ defaultValues: held as DefaultValues<T>, shouldFocusError: false });
  const {
    getValues,
    reset,
    formState: { isSubmitting },
  } = form;
  /** Of the fields changed here, those that opened has come to hold the same of. */
  const agreed = useRef<Partial<T>>({});
  /** The form opens anew with next, but for changed, the fields changed here; keep is what else of it stays. */
  const open = useCallback(
    (next: T, changed: Partial<T>, keep?: KeepStateOptions) => {
      agreed.current = pickBy(changed, (value, field) => isEqual(value, next[field])) as Partial<T>;
      setOpened(next);
      reset({ ...next, ...changed }, keep);
    },
    [reset]
  );
  /**
   * The form is saved: it opens anew with next, nerve's answer, but for the fields changed since sent was, and those
   * changed before that there was nothing of to send.
   */
  const follow = useCallback(
    (next: T, sent: T) => {
      const unsent = omit(agreed.current, Object.keys(changedFields(opened, sent)));
      open(next, { ...(unsent as Partial<T>), ...changedFields(sent, getValues()) });
    },
    [getValues, open, opened]
  );
  useEffect(() => {
    if (isSubmitting || isEmptyChange(changedFields(opened, held))) return;
    open(held, { ...agreed.current, ...changedFields(opened, getValues()) }, REFUSALS);
  }, [held, opened, open, getValues, isSubmitting]);
  return { form, opened, follow };
}
