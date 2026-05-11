import { describe, it, expect } from 'vitest';
import type { IntrospectionQuery, IntrospectionType } from 'graphql';
import { filterSchema } from '@/renderer/components/schema/filterSchema';

function makeSchema(types: IntrospectionType[], rootNames: { query?: string; mutation?: string; subscription?: string } = {}): IntrospectionQuery {
  return {
    __schema: {
      queryType: rootNames.query ? { name: rootNames.query } : null,
      mutationType: rootNames.mutation ? { name: rootNames.mutation } : null,
      subscriptionType: rootNames.subscription ? { name: rootNames.subscription } : null,
      types,
      directives: [],
    },
  } as unknown as IntrospectionQuery;
}

function obj(name: string, fields: { name: string; type?: string }[] = []): IntrospectionType {
  return {
    kind: 'OBJECT',
    name,
    fields: fields.map((f) => ({
      name: f.name,
      args: [],
      type: { kind: 'SCALAR', name: f.type ?? 'String' },
      isDeprecated: false,
      deprecationReason: null,
    })),
    interfaces: [],
  } as unknown as IntrospectionType;
}

describe('filterSchema — empty query', () => {
  it('returns all sections unfiltered when query is empty', () => {
    const schema = makeSchema([obj('User', [{ name: 'id' }]), obj('Post')]);
    const r = filterSchema(schema, '');
    expect(r.active).toBe(false);
    expect(r.objectTypes.map((t) => t.type.name)).toEqual(['Post', 'User']);
    expect(r.objectTypes.every((t) => t.visibleChildren === null)).toBe(true);
    expect(r.forceExpanded.sections.size).toBe(0);
    expect(r.forceExpanded.types.size).toBe(0);
    expect(r.hasAnyMatch).toBe(false);
  });

  it('treats whitespace-only query as empty', () => {
    const schema = makeSchema([obj('User')]);
    const r = filterSchema(schema, '   ');
    expect(r.active).toBe(false);
    expect(r.objectTypes).toHaveLength(1);
  });

  it('skips introspection types (names starting with __)', () => {
    const schema = makeSchema([obj('__Type'), obj('User')]);
    const r = filterSchema(schema, '');
    expect(r.objectTypes.map((t) => t.type.name)).toEqual(['User']);
  });

  it('excludes root operation types from objectTypes', () => {
    const schema = makeSchema([obj('Query', [{ name: 'me' }]), obj('User')], { query: 'Query' });
    const r = filterSchema(schema, '');
    expect(r.objectTypes.map((t) => t.type.name)).toEqual(['User']);
    expect(r.queryFields?.map((f) => f.name)).toEqual(['me']);
  });
});
