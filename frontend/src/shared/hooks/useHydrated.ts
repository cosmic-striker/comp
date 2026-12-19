"use client";

import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => undefined;

/**
 * Returns `true` only after the first client-side commit.
 * The server snapshot returns `false`, and the client snapshot returns `true`.
 * This is safe for concurrent React and avoids "setState during render" warnings.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}
