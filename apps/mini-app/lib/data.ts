"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { get } from "./api";
import { readShellView, type Section, type ShellRow, type ShellView } from "./resources";

/**
 * Last good response per key. A screen that opens again shows it at once and
 * refreshes behind it, instead of flashing a skeleton.
 */
const cache = new Map<string, unknown>();

let tick = 0;
const listeners = new Set<() => void>();

/** Asks every mounted resource to refresh quietly, e.g. after a change or a new pulse. */
export function refreshAll(): void {
  tick += 1;
  for (const listener of listeners) {
    listener();
  }
}

export function forgetCache(): void {
  cache.clear();
}

const inflight = new Map<string, Promise<unknown>>();

/**
 * Requests for the same key in the same refresh round share one fetch. A later
 * round (after a change) always fetches again, so it never sees stale data.
 */
function shared<T>(key: string, round: number, load: () => Promise<T>): Promise<T> {
  const flight = `${key}@${round}`;
  const running = inflight.get(flight) as Promise<T> | undefined;
  if (running !== undefined) {
    return running;
  }
  const promise = load().then((data) => {
    cache.set(key, data);
    return data;
  });
  inflight.set(flight, promise);
  const clear = () => {
    if (inflight.get(flight) === promise) {
      inflight.delete(flight);
    }
  };
  promise.then(clear, clear);
  return promise;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Changes whenever refreshAll runs, so local work (such as a quote) can redo itself too. */
export function useRefreshTick(): number {
  return useSyncExternalStore(
    subscribe,
    () => tick,
    () => 0,
  );
}

export interface Resource<T> {
  readonly data: T | null;
  readonly error: unknown;
  readonly loading: boolean;
  reload(): void;
}

interface ResourceState<T> {
  readonly key: string | null;
  readonly data: T | null;
  readonly error: unknown;
  readonly loading: boolean;
}

export function useResource<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
  options: { readonly auto?: boolean } = {},
): Resource<T> {
  const auto = options.auto ?? true;
  const latestTick = useRefreshTick();
  const [frozenTick, setFrozenTick] = useState(latestTick);
  const [nonce, setNonce] = useState(0);
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  const [state, setState] = useState<ResourceState<T>>(() => ({
    key,
    data: key === null ? null : ((cache.get(key) as T | undefined) ?? null),
    error: null,
    loading: key !== null,
  }));

  useEffect(() => {
    if (auto) {
      setFrozenTick(latestTick);
    }
  }, [auto, latestTick]);

  useEffect(() => {
    if (key === null) {
      setState({ key, data: null, error: null, loading: false });
      return;
    }
    let active = true;
    setState((previous) => ({
      key,
      data: previous.key === key ? previous.data : ((cache.get(key) as T | undefined) ?? null),
      error: null,
      loading: true,
    }));
    shared(key, frozenTick, () => loader.current(new AbortController().signal)).then(
      (data) => {
        if (active) {
          setState({ key, data, error: null, loading: false });
        }
      },
      (error: unknown) => {
        if (active) {
          setState((previous) => ({ ...previous, key, error, loading: false }));
        }
      },
    );
    return () => {
      active = false;
    };
  }, [key, nonce, frozenTick]);

  const reload = useCallback(() => {
    setNonce((value) => value + 1);
  }, []);

  const current = state.key === key ? state : { key, data: null, error: null, loading: true };
  return { data: current.data, error: current.error, loading: current.loading, reload };
}

export interface SectionList {
  readonly view: ShellView | null;
  readonly rows: readonly ShellRow[];
  readonly next: string | null;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly error: unknown;
  loadMore(): void;
  reload(): void;
}

interface ExtraPages {
  readonly key: string;
  readonly rows: readonly ShellRow[];
  readonly next: string | null;
  readonly loading: boolean;
}

/** One section of the shell API, with keyset pages appended as the list scrolls. */
export function useSection(section: Section, filter: string | null): SectionList {
  const query = filter === null ? "" : `?filter=${encodeURIComponent(filter)}`;
  const key = `shell:${section}${query}`;
  const [extra, setExtra] = useState<ExtraPages | null>(null);
  const paged = extra !== null && extra.key === key && extra.rows.length > 0;
  // While older pages are open, a background refresh would drop them; wait for a manual one.
  const first = useResource(key, (signal) => get(`/api/v1/shell/${section}${query}`, readShellView, { signal }), {
    auto: !paged,
  });
  const view = first.data;

  useEffect(() => {
    setExtra(null);
  }, [view]);

  const ownExtra = extra !== null && extra.key === key ? extra : null;
  const rows = view === null ? [] : ownExtra === null ? view.rows : [...view.rows, ...ownExtra.rows];
  const next = ownExtra === null ? (view?.next ?? null) : ownExtra.next;
  const loadingMore = ownExtra?.loading ?? false;

  const loadMore = useCallback(() => {
    if (next === null || loadingMore) {
      return;
    }
    const params = new URLSearchParams();
    if (filter !== null) {
      params.set("filter", filter);
    }
    params.set("cursor", next);
    setExtra((previous) => ({
      key,
      rows: previous?.key === key ? previous.rows : [],
      next,
      loading: true,
    }));
    get(`/api/v1/shell/${section}?${params.toString()}`, readShellView).then(
      (page) => {
        setExtra((previous) => ({
          key,
          rows: [...(previous?.key === key ? previous.rows : []), ...page.rows],
          next: page.next,
          loading: false,
        }));
      },
      () => {
        setExtra((previous) => (previous === null ? null : { ...previous, loading: false }));
      },
    );
  }, [filter, key, loadingMore, next, section]);

  const reload = useCallback(() => {
    setExtra(null);
    first.reload();
  }, [first]);

  return { view, rows, next, loading: first.loading, loadingMore, error: first.error, loadMore, reload };
}
