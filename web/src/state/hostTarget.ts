import { useSyncExternalStore } from 'react';

/**
 * Which host the Metrics page shows: this one, or a linked Outpost node (proxied through
 * /api/remote-host/:nodeId). Kept per browser tab.
 */
export interface HostTarget {
  nodeId: string | null;
  name: string | null;
}

const KEY = 'outpost_host_target';
let target: HostTarget = (() => {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as HostTarget;
  } catch {
    // ignore
  }
  return { nodeId: null, name: null };
})();
const listeners = new Set<() => void>();

export function setHostTarget(next: HostTarget) {
  target = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private mode
  }
  listeners.forEach((l) => l());
}

export function useHostTarget(): HostTarget {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => target
  );
}

/** API path for the selected host: /host/… locally, /remote-host/<id>/… for a linked host. */
export function hostApi(path: string, t: HostTarget = target): string {
  return t.nodeId ? `/remote-host/${encodeURIComponent(t.nodeId)}${path}` : `/host${path}`;
}
