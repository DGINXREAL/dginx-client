import { create } from 'zustand';
import type { GraphQLSchema, IntrospectionQuery } from 'graphql';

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
}

export const useSchemaStore = create<State>((_set, get) => ({
  entries: new Map(),
  order: [],
  inFlight: new Map(),
  getEntry: (key) => get().entries.get(key),
}));
