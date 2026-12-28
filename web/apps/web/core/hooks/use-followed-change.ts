/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useLayoutEffect, useRef } from "react";
// lib
import { followInSession, type ChangeFollowers } from "@/lib/in-session";
// local imports
import { useRefusalToast } from "./use-refusal-toast";
import { useSendings } from "./use-sending";

/** Whether a component is still there, read as nerve answers. */
export type Mounted = { readonly current: boolean };

/** Whether the component that calls it is mounted, the same object for its lifetime. */
export function useMounted(): Mounted {
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}

/** What follows a change: once nerve has made it, and once it is refused, where that is not nerve's reason in a toast. */
type Followers<T> = Pick<ChangeFollowers<T>, "done"> & Partial<Pick<ChangeFollowers<T>, "failed">>;

/**
 * The changes a component sends, one of a key at a time (useSendings), and follows. Each is followed in the
 * session it was sent in (followInSession) and while the component is there, or the page that the change may take the
 * component from (its Mounted): late, nerve's answer reaches the store alone. send gives, once the change has settled,
 * whether it was sent and the page is still there.
 */
export function useFollowedChanges(page?: Mounted) {
  const own = useMounted();
  const there = page ?? own;
  const toastRefusal = useRefusalToast();
  const { out, send: sendOne } = useSendings();

  const send = async <T>(key: string, change: () => Promise<T>, followers: Followers<T> = {}): Promise<boolean> => {
    const { done, failed = toastRefusal } = followers;
    const followed = await sendOne(key, async () => {
      await followInSession(change, {
        done: (answer) => (there.current ? done?.(answer) : undefined),
        failed: (error) => (there.current ? failed(error) : undefined),
      });
      return there.current;
    });
    return followed ?? false;
  };

  return { out, send };
}

/** The changes a component sends one at a time (useFollowedChanges): busy while one is out. */
export function useFollowedChange(page?: Mounted) {
  const { out, send } = useFollowedChanges(page);
  return {
    busy: out.size > 0,
    send: <T>(change: () => Promise<T>, followers?: Followers<T>) => send("", change, followers),
  };
}
