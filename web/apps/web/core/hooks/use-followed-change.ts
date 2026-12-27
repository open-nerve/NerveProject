/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useLayoutEffect, useRef, useState } from "react";
// lib
import { followInSession, type ChangeFollowers } from "@/lib/in-session";
// local imports
import { useRefusalToast } from "./use-refusal-toast";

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
 * The changes a component sends and follows, each of a key: one of a key at a time (asked again while it is out, it
 * sends nothing, though the page has yet to show it out), out giving the keys that are. Each is followed in the
 * session it was sent in (followInSession) and while the component is there, or the page that the change may take the
 * component from (its Mounted): late, nerve's answer reaches the store alone. send gives, once the change has settled,
 * whether it was sent and the page is still there.
 */
export function useFollowedChanges(page?: Mounted) {
  const own = useMounted();
  const there = page ?? own;
  const toastRefusal = useRefusalToast();
  // the guard is the ref, read in the turn a change is asked for; the state only shows it out
  const sent = useRef(new Set<string>());
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());

  const send = async <T>(key: string, change: () => Promise<T>, followers: Followers<T> = {}): Promise<boolean> => {
    if (sent.current.has(key)) return false;
    const { done, failed = toastRefusal } = followers;
    sent.current.add(key);
    setOut(new Set(sent.current));
    await followInSession(change, {
      done: (answer) => (there.current ? done?.(answer) : undefined),
      failed: (error) => (there.current ? failed(error) : undefined),
    });
    sent.current.delete(key);
    if (there.current) setOut(new Set(sent.current));
    return there.current;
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
