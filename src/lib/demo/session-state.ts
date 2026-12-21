"use client";

import {
  useCallback,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";

interface CacheEntry {
  raw: string | null;
  value: unknown;
}

const cache = new Map<string, CacheEntry>();
const listeners = new Map<string, Set<() => void>>();

function notify(key: string): void {
  listeners.get(key)?.forEach((listener) => listener());
}

function noopSubscribe(): () => void {
  return () => {};
}

function getHydrated(): boolean {
  return true;
}

function getServerHydrated(): boolean {
  return false;
}

/**
 * Demo-only state that survives client-side navigation via sessionStorage and
 * never reaches a backend. useSyncExternalStore keeps the server snapshot
 * deterministic while the browser reads storage after hydration.
 */
export function useSessionState<T>(
  key: string,
  initialValue: T
): [T, Dispatch<SetStateAction<T>>, boolean, () => void] {
  const getSnapshot = useCallback(() => {
    const raw =
      typeof window === "undefined"
        ? null
        : window.sessionStorage.getItem(key);
    const cached = cache.get(key);

    if (cached && cached.raw === raw) {
      return cached.value as T;
    }

    let value: T;
    if (raw === null) {
      value = initialValue;
    } else {
      try {
        value = JSON.parse(raw) as T;
      } catch {
        value = initialValue;
      }
    }

    cache.set(key, { raw, value });
    return value;
  }, [initialValue, key]);

  const subscribe = useCallback(
    (listener: () => void) => {
      let set = listeners.get(key);
      if (!set) {
        set = new Set();
        listeners.set(key, set);
      }
      set.add(listener);

      const onStorage = (event: StorageEvent) => {
        if (event.key === key || event.key === null) notify(key);
      };
      window.addEventListener("storage", onStorage);

      return () => {
        set?.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    [key]
  );

  const value = useSyncExternalStore(subscribe, getSnapshot, () => initialValue);
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    getHydrated,
    getServerHydrated
  );

  const setValue: Dispatch<SetStateAction<T>> = useCallback(
    (action) => {
      const current = getSnapshot();
      const next =
        typeof action === "function"
          ? (action as (previous: T) => T)(current)
          : action;

      try {
        window.sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Ignore storage failures; the UI still works for this session.
      }
      notify(key);
    },
    [getSnapshot, key]
  );

  const reset = useCallback(() => setValue(initialValue), [initialValue, setValue]);

  return [value, setValue, hydrated, reset];
}
