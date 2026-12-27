/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState, useEffect, useCallback } from "react";
// local imports
import { siteStorage } from "./site-storage";

const getValueFromLocalStorage = (key: string, defaultValue: any) => {
  try {
    const item = siteStorage.getItem(key);
    return item ? JSON.parse(item) : defaultValue;
  } catch (_error) {
    // not JSON
    siteStorage.removeItem(key);
    return defaultValue;
  }
};

/** Keeps a value under a key of the browser's storage, for every useLocalStorage of the key to show. */
export const setLocalStorage = <T,>(key: string, value: T) => {
  siteStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new Event(`local-storage:${key}`));
};

export const useLocalStorage = <T,>(key: string, initialValue: T) => {
  const [storedValue, setStoredValue] = useState<T | null>(() => getValueFromLocalStorage(key, initialValue));

  const setValue = useCallback(
    (value: T) => {
      setStoredValue(value);
      setLocalStorage(key, value);
    },
    [key]
  );

  const clearValue = useCallback(() => {
    siteStorage.removeItem(key);
    setStoredValue(null);
    window.dispatchEvent(new Event(`local-storage:${key}`));
  }, [key]);

  const reHydrate = useCallback(() => {
    const data = getValueFromLocalStorage(key, initialValue);
    setStoredValue(data);
  }, [key, initialValue]);

  useEffect(() => {
    window.addEventListener(`local-storage:${key}`, reHydrate);
    return () => {
      window.removeEventListener(`local-storage:${key}`, reHydrate);
    };
  }, [key, reHydrate]);

  return { storedValue, setValue, clearValue } as const;
};
