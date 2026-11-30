import { useSyncExternalStore } from 'react';

/**
 * How many requests to the server are waiting for an answer right now. The API client counts them in (see api.ts); the
 * global loading bar and spinner read it. Answers served from the app's own short-term copy never touch the server, so
 * they never show a loader.
 */
let pending = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const trackRequestStart = () => { pending++; emit(); };
export const trackRequestEnd = () => { pending = Math.max(0, pending - 1); emit(); };

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

/** True while at least one tracked request is waiting. */
export const useIsFetching = (): boolean => useSyncExternalStore(subscribe, () => pending > 0);
