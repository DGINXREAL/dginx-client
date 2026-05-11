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

function input(name: string, fields: { name: string; type?: string }[] = []): IntrospectionType {
  return {
    kind: 'INPUT_OBJECT',
    name,
    inputFields: fields.map((f) => ({
      name: f.name,
      type: { kind: 'SCALAR', name: f.type ?? 'String' },
    })),
  } as unknown as IntrospectionType;
}

function enm(name: string, values: string[] = []): IntrospectionType {
  return {
    kind: 'ENUM',
    name,
    enumValues: values.map((v) => ({ name: v, isDeprecated: false, deprecationReason: null })),
  } as unknown as IntrospectionType;
}

function scalar(name: string): IntrospectionType {
  return { kind: 'SCALAR', name } as unknown as IntrospectionType;
}

describe('filterSchema — type name matches', () => {
  it('matches object types by name (case-insensitive substring)', () => {
    const schema = makeSchema([obj('User'), obj('Post'), obj('UserProfile')]);
    const r = filterSchema(schema, 'user');
    expect(r.active).toBe(true);
    expect(r.objectTypes.map((t) => t.type.name)).toEqual(['User', 'UserProfile']);
    expect(r.objectTypes.every((t) => t.visibleChildren === null)).toBe(true);
  });

  it('matches input types by name', () => {
    const schema = makeSchema([input('OrderInput'), input('UserInput'), input('Foo')]);
    const r = filterSchema(schema, 'input');
    expect(r.inputTypes.map((t) => t.type.name)).toEqual(['OrderInput', 'UserInput']);
  });

  it('matches enum types by name', () => {
    const schema = makeSchema([enm('Color'), enm('Status')]);
    const r = filterSchema(schema, 'color');
    expect(r.enumTypes.map((t) => t.type.name)).toEqual(['Color']);
  });

  it('matches scalar types by name', () => {
    const schema = makeSchema([scalar('DateTime'), scalar('JSON'), scalar('URL')]);
    const r = filterSchema(schema, 'date');
    expect(r.scalarTypes.map((t) => t.name)).toEqual(['DateTime']);
  });

  it('a name-matched type carries visibleChildren: null', () => {
    const schema = makeSchema([obj('User', [{ name: 'id' }, { name: 'email' }])]);
    const r = filterSchema(schema, 'user');
    expect(r.objectTypes).toHaveLength(1);
    expect(r.objectTypes[0]?.visibleChildren).toBeNull();
  });
});

describe('filterSchema — descendant match (object fields)', () => {
  it('includes a type when one of its fields matches; visibleChildren contains only matches', () => {
    const schema = makeSchema([
      obj('User', [{ name: 'id' }, { name: 'email' }, { name: 'name' }]),
    ]);
    const r = filterSchema(schema, 'email');
    expect(r.objectTypes).toHaveLength(1);
    const u = r.objectTypes[0]!;
    expect(u.type.name).toBe('User');
    expect(u.visibleChildren).toEqual(new Set(['email']));
  });

  it('a name-matched type retains visibleChildren: null even if children also match', () => {
    const schema = makeSchema([
      obj('User', [{ name: 'id' }, { name: 'username' }]),
    ]);
    const r = filterSchema(schema, 'user');
    expect(r.objectTypes).toHaveLength(1);
    expect(r.objectTypes[0]?.visibleChildren).toBeNull();
  });

  it('descendant-only match adds the type to forceExpanded.types', () => {
    const schema = makeSchema([
      obj('User', [{ name: 'email' }]),
    ]);
    const r = filterSchema(schema, 'email');
    expect(r.forceExpanded.types.has('User')).toBe(true);
    expect(r.forceExpanded.sections.has('objects')).toBe(true);
  });

  it('UNION types only match by name (no descent attempted)', () => {
    const union = {
      kind: 'UNION',
      name: 'SearchResult',
      possibleTypes: [{ kind: 'OBJECT', name: 'User' }, { kind: 'OBJECT', name: 'Post' }],
    } as unknown as IntrospectionType;
    const schema = makeSchema([union, obj('User'), obj('Post')]);
    const r = filterSchema(schema, 'searchresult');
    expect(r.objectTypes.map((t) => t.type.name)).toEqual(['SearchResult']);
  });
});

describe('filterSchema — descendant match (inputs and enums)', () => {
  it('includes an input type when one of its input fields matches', () => {
    const schema = makeSchema([
      input('OrderInput', [{ name: 'productId' }, { name: 'quantity' }]),
    ]);
    const r = filterSchema(schema, 'quantity');
    expect(r.inputTypes).toHaveLength(1);
    expect(r.inputTypes[0]?.visibleChildren).toEqual(new Set(['quantity']));
    expect(r.forceExpanded.types.has('OrderInput')).toBe(true);
    expect(r.forceExpanded.sections.has('inputs')).toBe(true);
  });

  it('includes an enum when one of its values matches', () => {
    const schema = makeSchema([enm('Status', ['PENDING', 'CANCELLED', 'DELIVERED'])]);
    const r = filterSchema(schema, 'cancel');
    expect(r.enumTypes).toHaveLength(1);
    expect(r.enumTypes[0]?.visibleChildren).toEqual(new Set(['CANCELLED']));
    expect(r.forceExpanded.types.has('Status')).toBe(true);
  });

  it('name-matched input keeps visibleChildren: null even if input fields also match', () => {
    const schema = makeSchema([input('UserInput', [{ name: 'username' }])]);
    const r = filterSchema(schema, 'user');
    expect(r.inputTypes[0]?.visibleChildren).toBeNull();
  });

  it('descendant-only enum match preserves name-match for other enums', () => {
    const schema = makeSchema([
      enm('Status', ['PENDING']),
      enm('PendingFlag', ['ON', 'OFF']),
    ]);
    const r = filterSchema(schema, 'pending');
    const byNameMap = new Map(r.enumTypes.map((t) => [t.type.name, t]));
    expect(byNameMap.get('Status')?.visibleChildren).toEqual(new Set(['PENDING']));
    expect(byNameMap.get('PendingFlag')?.visibleChildren).toBeNull();
  });
});

describe('filterSchema — root operation fields', () => {
  it('filters Query root fields by field name', () => {
    const schema = makeSchema(
      [obj('Query', [{ name: 'me' }, { name: 'user' }, { name: 'posts' }])],
      { query: 'Query' },
    );
    const r = filterSchema(schema, 'user');
    expect(r.queryFields?.map((f) => f.name)).toEqual(['user']);
    expect(r.forceExpanded.sections.has('queries')).toBe(true);
  });

  it('filters Mutation and Subscription roots independently', () => {
    const schema = makeSchema(
      [
        obj('Query', [{ name: 'me' }]),
        obj('Mutation', [{ name: 'createUser' }, { name: 'deletePost' }]),
        obj('Subscription', [{ name: 'userUpdated' }]),
      ],
      { query: 'Query', mutation: 'Mutation', subscription: 'Subscription' },
    );
    const r = filterSchema(schema, 'user');
    expect(r.queryFields).toEqual([]);
    expect(r.mutationFields?.map((f) => f.name)).toEqual(['createUser']);
    expect(r.subscriptionFields?.map((f) => f.name)).toEqual(['userUpdated']);
    expect(r.forceExpanded.sections.has('mutations')).toBe(true);
    expect(r.forceExpanded.sections.has('subscriptions')).toBe(true);
    expect(r.forceExpanded.sections.has('queries')).toBe(false);
  });

  it('returns null root field arrays when the schema has no root operation type', () => {
    const schema = makeSchema([obj('User')]);
    const r = filterSchema(schema, 'user');
    expect(r.queryFields).toBeNull();
    expect(r.mutationFields).toBeNull();
    expect(r.subscriptionFields).toBeNull();
  });
});

describe('filterSchema — edge cases', () => {
  it('returns empty sections and hasAnyMatch=false when nothing matches', () => {
    const schema = makeSchema([obj('User'), input('OrderInput'), enm('Color', ['RED'])]);
    const r = filterSchema(schema, 'xyzzy');
    expect(r.active).toBe(true);
    expect(r.objectTypes).toEqual([]);
    expect(r.inputTypes).toEqual([]);
    expect(r.enumTypes).toEqual([]);
    expect(r.scalarTypes).toEqual([]);
    expect(r.queryFields).toBeNull();
    expect(r.hasAnyMatch).toBe(false);
    expect(r.forceExpanded.sections.size).toBe(0);
  });

  it('matching is case-insensitive in both directions', () => {
    const schema = makeSchema([obj('UserProfile', [{ name: 'createdAt' }])]);
    const upper = filterSchema(schema, 'USER');
    const lower = filterSchema(schema, 'user');
    expect(upper.objectTypes.map((t) => t.type.name)).toEqual(['UserProfile']);
    expect(lower.objectTypes.map((t) => t.type.name)).toEqual(['UserProfile']);
  });

  it('descendant match across multiple sections populates all relevant forceExpanded entries', () => {
    const schema = makeSchema(
      [
        obj('Query', [{ name: 'getThing' }]),
        obj('Thing', [{ name: 'thingId' }]),
        input('ThingInput', [{ name: 'thingId' }]),
      ],
      { query: 'Query' },
    );
    const r = filterSchema(schema, 'thing');
    expect(r.forceExpanded.sections.has('queries')).toBe(true);
    expect(r.forceExpanded.sections.has('objects')).toBe(true);
    expect(r.forceExpanded.sections.has('inputs')).toBe(true);
  });
});
