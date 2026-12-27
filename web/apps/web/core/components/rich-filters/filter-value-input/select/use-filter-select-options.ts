/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { IFilterOption, TMultiSelectFilterFieldConfig, TSingleSelectFilterFieldConfig } from "@nerve/types";

type Config = TSingleSelectFilterFieldConfig<string> | TMultiSelectFilterFieldConfig<string>;
type Answer = { options: IFilterOption<string>[]; error: unknown };

const answered = (options: IFilterOption<string>[]): Answer => ({ options, error: undefined });
const refused = (error: unknown): Answer => ({ options: [], error: error ?? new Error("Options unavailable") });
const PENDING: Answer = answered([]);

/** What the config gives at once, its options or its failure, or the promise of them. */
function ask({ getOptions }: Config): Answer | Promise<Answer> {
  try {
    const given = typeof getOptions === "function" ? getOptions() : getOptions;
    return given instanceof Promise ? given.then(answered, refused) : answered(given);
  } catch (error) {
    return refused(error);
  }
}

/**
 * Owns only this input's option read, never a domain directory or permission decision. Options that the config gives at
 * once are there as the input is first drawn with it: a value chosen is never shown as unavailable meanwhile.
 */
export function useFilterSelectOptions(config: Config) {
  const [attempt, setAttempt] = useState(0);
  const [late, setLate] = useState<{ asked: Promise<Answer>; answer: Answer }>();
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  // A retry asks the same config again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const asked = useMemo(() => ask(config), [config, attempt]);
  useEffect(() => {
    if (!(asked instanceof Promise)) return;
    let current = true;
    void asked.then((answer) => {
      if (current) setLate({ asked, answer });
      return undefined;
    });
    return () => {
      current = false;
    };
  }, [asked]);
  const answer = asked instanceof Promise ? (late?.asked === asked ? late.answer : undefined) : asked;
  return { ...(answer ?? PENDING), loading: !answer, retry };
}
