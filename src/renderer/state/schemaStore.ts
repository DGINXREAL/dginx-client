import { create } from 'zustand';
import type { GraphQLSchema, IntrospectionQuery } from 'graphql';
import type { IntrospectInput } from '@/shared/api';

const CACHE_CAP = 16;

export type SchemaEntry =
  | { status: 'loading' }
  | { status: 'ready'; introspection: IntrospectionQuery; schema: GraphQLSchema }
  | { status: 'error'; error: string };

export type CacheKey = string;

export const makeCacheKey = (
  projectPath: string | null,
  envName: string | null,
  resolvedUrl: string,
): CacheKey => `${projectPath ?? ''}|${envName ?? ''}|${resolvedUrl}`;

interface State {
  entries: Map<CacheKey, SchemaEntry>;
  order: CacheKey[];
  inFlight: Map<CacheKey, Promise<void>>;
  getEntry: (key: CacheKey) => SchemaEntry | undefined;
  fetchIfMissing: (key: CacheKey, input: IntrospectInput) => Promise<void>;
  refresh: (key: CacheKey, input: IntrospectInput) => Promise<void>;
}

const setEntry = (
  state: State,
  key: CacheKey,
  entry: SchemaEntry,
): Pick<State, 'entries' | 'order'> => {
  const entries = new Map(state.entries);
  entries.set(key, entry);
  const order = state.order.filter((k) => k !== key);
  order.push(key);
  while (order.length > CACHE_CAP) {
    const dropped = order.shift();
    if (dropped !== undefined) entries.delete(dropped);
  }
  return { entries, order };
};

const runFetch = async (
  set: (partial: Partial<State> | ((s: State) => Partial<State>)) => void,
  get: () => State,
  key: CacheKey,
  input: IntrospectInput,
): Promise<void> => {
  set((s) => setEntry(s, key, { status: 'loading' }));
  try {
    const { api } = await import('@/renderer/lib/api');
    const { buildClientSchema } = await import('graphql');
    const result = await api.schema.introspect(input);
    if (!result.ok) {
      set((s) => setEntry(s, key, { status: 'error', error: `${result.kind}: ${result.message}` }));
      return;
    }
    const schema = buildClientSchema(result.introspection);
    set((s) => setEntry(s, key, { status: 'ready', introspection: result.introspection, schema }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    set((s) => setEntry(s, key, { status: 'error', error: message }));
  } finally {
    const inFlight = new Map(get().inFlight);
    inFlight.delete(key);
    set({ inFlight });
  }
};

export const useSchemaStore = create<State>((set, get) => ({
  entries: new Map(),
  order: [],
  inFlight: new Map(),
  getEntry: (key) => get().entries.get(key),
  fetchIfMissing: async (key, input) => {
    const existing = get().entries.get(key);
    if (existing?.status === 'ready') return;
    const inFlightExisting = get().inFlight.get(key);
    if (inFlightExisting) return inFlightExisting;
    const promise = runFetch(set, get, key, input);
    const inFlight = new Map(get().inFlight);
    inFlight.set(key, promise);
    set({ inFlight });
    return promise;
  },
  refresh: async (key, input) => {
    const existing = get().inFlight.get(key);
    if (existing) await existing;
    const promise = runFetch(set, get, key, input);
    const inFlight = new Map(get().inFlight);
    inFlight.set(key, promise);
    set({ inFlight });
    return promise;
  },
}));
