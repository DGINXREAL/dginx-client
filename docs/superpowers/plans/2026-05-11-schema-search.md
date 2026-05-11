# Schema Inspector Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a filter-style search to the GraphQL schema inspector that prunes the tree to matching rows, force-expands containers with matches, and highlights matched substrings.

**Architecture:** A pure `filterSchema` helper subsumes the existing derived-data computation in `SchemaTree`, taking the introspection result and a query string and returning pruned section lists plus a `forceExpanded` set. A small `<Highlighted>` component (built on a pure `splitByQuery` helper) wraps the matched substring. A new `SchemaSearchInput` sits between the panel header and the scroll container. `SchemaPanel` owns the query state; `SchemaTree` consumes it as a prop.

**Tech Stack:** React 19, TypeScript, Tailwind, `graphql` types (`IntrospectionQuery`), `lucide-react` icons, `vitest` + `@testing-library/react` for tests.

---

## File Structure

**New files:**
- `src/renderer/components/schema/filterSchema.ts` — pure filter helper
- `src/renderer/components/schema/highlight.tsx` — `splitByQuery` + `<Highlighted>`
- `src/renderer/components/schema/SchemaSearchInput.tsx` — input component
- `src/test/filterSchema.test.ts` — filter helper unit tests
- `src/test/highlight.test.ts` — splitByQuery unit tests

**Modified files:**
- `src/renderer/components/schema/SchemaPanel.tsx` — adds `query` state, renders `SchemaSearchInput`
- `src/renderer/components/schema/SchemaTree.tsx` — accepts `query` prop, integrates `filterSchema`, overrides expansion, applies highlighting, renders empty state

---

## Task 1: `filterSchema` skeleton + empty-query passthrough

**Files:**
- Create: `src/renderer/components/schema/filterSchema.ts`
- Test: `src/test/filterSchema.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/test/filterSchema.test.ts`:

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- filterSchema`
Expected: FAIL with `Cannot find module '@/renderer/components/schema/filterSchema'`.

- [ ] **Step 3: Create the helper skeleton**

Create `src/renderer/components/schema/filterSchema.ts`:

```ts
import type {
  IntrospectionQuery,
  IntrospectionType,
  IntrospectionField,
  IntrospectionInputValue,
} from 'graphql';

export type Section =
  | 'queries'
  | 'mutations'
  | 'subscriptions'
  | 'objects'
  | 'inputs'
  | 'enums'
  | 'scalars';

export interface FilteredType {
  type: IntrospectionType;
  /** When non-null, the renderer must show only children whose names are in this set. */
  visibleChildren: ReadonlySet<string> | null;
}

export interface FilterResult {
  queryFields:        ReadonlyArray<IntrospectionField> | null;
  mutationFields:     ReadonlyArray<IntrospectionField> | null;
  subscriptionFields: ReadonlyArray<IntrospectionField> | null;
  objectTypes:        ReadonlyArray<FilteredType>;
  inputTypes:         ReadonlyArray<FilteredType>;
  enumTypes:          ReadonlyArray<FilteredType>;
  scalarTypes:        ReadonlyArray<IntrospectionType>;
  typeToSection:      ReadonlyMap<string, Section>;
  forceExpanded:      { sections: ReadonlySet<Section>; types: ReadonlySet<string> };
  hasAnyMatch:        boolean;
  /** True when the normalized query is non-empty. */
  active:             boolean;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

const isObjectLike = (t: IntrospectionType) =>
  t.kind === 'OBJECT' || t.kind === 'INTERFACE' || t.kind === 'UNION';

export function filterSchema(introspection: IntrospectionQuery, query: string): FilterResult {
  const schema = introspection.__schema;
  const normalized = query.trim().toLowerCase();
  const active = normalized.length > 0;

  const queryName = schema.queryType?.name;
  const mutationName = schema.mutationType?.name;
  const subscriptionName = schema.subscriptionType?.name;

  const findType = (name: string | undefined) =>
    name ? schema.types.find((t) => t.name === name) : undefined;

  const sortedFields = (t: IntrospectionType | undefined): ReadonlyArray<IntrospectionField> | null => {
    if (!t || t.kind !== 'OBJECT' || !t.fields) return null;
    return [...t.fields].sort(byName);
  };

  const queryFieldsAll = sortedFields(findType(queryName));
  const mutationFieldsAll = sortedFields(findType(mutationName));
  const subscriptionFieldsAll = sortedFields(findType(subscriptionName));

  const userTypes = schema.types.filter(
    (t) =>
      !t.name.startsWith('__') &&
      t.name !== queryName &&
      t.name !== mutationName &&
      t.name !== subscriptionName,
  );

  const objectTypesAll = userTypes.filter(isObjectLike).sort(byName);
  const inputTypesAll = userTypes.filter((t) => t.kind === 'INPUT_OBJECT').sort(byName);
  const enumTypesAll = userTypes.filter((t) => t.kind === 'ENUM').sort(byName);
  const scalarTypesAll = userTypes.filter((t) => t.kind === 'SCALAR').sort(byName);

  const typeToSection = new Map<string, Section>();
  objectTypesAll.forEach((t) => typeToSection.set(t.name, 'objects'));
  inputTypesAll.forEach((t) => typeToSection.set(t.name, 'inputs'));
  enumTypesAll.forEach((t) => typeToSection.set(t.name, 'enums'));
  scalarTypesAll.forEach((t) => typeToSection.set(t.name, 'scalars'));

  if (!active) {
    return {
      queryFields: queryFieldsAll,
      mutationFields: mutationFieldsAll,
      subscriptionFields: subscriptionFieldsAll,
      objectTypes: objectTypesAll.map((type) => ({ type, visibleChildren: null })),
      inputTypes: inputTypesAll.map((type) => ({ type, visibleChildren: null })),
      enumTypes: enumTypesAll.map((type) => ({ type, visibleChildren: null })),
      scalarTypes: scalarTypesAll,
      typeToSection,
      forceExpanded: { sections: new Set(), types: new Set() },
      hasAnyMatch: false,
      active: false,
    };
  }

  // Active-query branch will be implemented in subsequent tasks.
  // Placeholder: return empty filtered result so we can iterate task by task.
  return {
    queryFields: null,
    mutationFields: null,
    subscriptionFields: null,
    objectTypes: [],
    inputTypes: [],
    enumTypes: [],
    scalarTypes: [],
    typeToSection,
    forceExpanded: { sections: new Set(), types: new Set() },
    hasAnyMatch: false,
    active: true,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- filterSchema`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/schema/filterSchema.ts src/test/filterSchema.test.ts
git commit -m "feat(schema): add filterSchema skeleton with empty-query passthrough"
```

---

## Task 2: `filterSchema` — type-name matching

**Files:**
- Modify: `src/renderer/components/schema/filterSchema.ts`
- Modify: `src/test/filterSchema.test.ts`

- [ ] **Step 1: Append failing tests**

Append to `src/test/filterSchema.test.ts` (before the final `});` of the file if there is one — these are new `describe` blocks at top level):

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- filterSchema`
Expected: 5 new tests FAIL (all return arrays empty because active-query branch is a placeholder).

- [ ] **Step 3: Implement type-name matching**

In `src/renderer/components/schema/filterSchema.ts`, replace the placeholder return at the end of `filterSchema` (the block after `// Active-query branch …`) with:

```ts
  const matches = (name: string) => name.toLowerCase().includes(normalized);

  const filterByName = <T extends IntrospectionType>(types: ReadonlyArray<T>): T[] =>
    types.filter((t) => matches(t.name));

  const wrap = (types: ReadonlyArray<IntrospectionType>): FilteredType[] =>
    types.map((type) => ({ type, visibleChildren: null }));

  const matchedObjectsByName = filterByName(objectTypesAll);
  const matchedInputsByName = filterByName(inputTypesAll);
  const matchedEnumsByName = filterByName(enumTypesAll);
  const matchedScalars = filterByName(scalarTypesAll);

  const forceSections = new Set<Section>();
  const forceTypes = new Set<string>();
  if (matchedObjectsByName.length) forceSections.add('objects');
  if (matchedInputsByName.length) forceSections.add('inputs');
  if (matchedEnumsByName.length) forceSections.add('enums');
  if (matchedScalars.length) forceSections.add('scalars');

  const hasAnyMatch =
    matchedObjectsByName.length +
      matchedInputsByName.length +
      matchedEnumsByName.length +
      matchedScalars.length > 0;

  return {
    queryFields: null,
    mutationFields: null,
    subscriptionFields: null,
    objectTypes: wrap(matchedObjectsByName),
    inputTypes: wrap(matchedInputsByName),
    enumTypes: wrap(matchedEnumsByName),
    scalarTypes: matchedScalars,
    typeToSection,
    forceExpanded: { sections: forceSections, types: forceTypes },
    hasAnyMatch,
    active: true,
  };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- filterSchema`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/schema/filterSchema.ts src/test/filterSchema.test.ts
git commit -m "feat(schema): filter types by name match"
```

---

## Task 3: `filterSchema` — descendant matching for OBJECT/INTERFACE fields

**Files:**
- Modify: `src/renderer/components/schema/filterSchema.ts`
- Modify: `src/test/filterSchema.test.ts`

- [ ] **Step 1: Append failing tests**

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- filterSchema`
Expected: 4 new tests FAIL — types without name matches are absent from results.

- [ ] **Step 3: Implement descendant matching for fields**

In `filterSchema.ts`, **replace the entire active-query block** (everything after `if (!active) { … }`) with:

```ts
  const matches = (name: string) => name.toLowerCase().includes(normalized);

  const forceSections = new Set<Section>();
  const forceTypes = new Set<string>();

  const matchedNameSet = <T extends { name: string }>(arr: ReadonlyArray<T>): Set<string> => {
    const out = new Set<string>();
    for (const x of arr) if (matches(x.name)) out.add(x.name);
    return out;
  };

  const filteredObjects: FilteredType[] = [];
  for (const type of objectTypesAll) {
    const nameMatch = matches(type.name);
    const fields = (type.kind === 'OBJECT' || type.kind === 'INTERFACE') ? type.fields : null;
    const childMatches = fields ? matchedNameSet(fields) : new Set<string>();
    if (nameMatch) {
      filteredObjects.push({ type, visibleChildren: null });
      if (childMatches.size > 0) forceTypes.add(type.name);
    } else if (childMatches.size > 0) {
      filteredObjects.push({ type, visibleChildren: childMatches });
      forceTypes.add(type.name);
    }
  }
  if (filteredObjects.length) forceSections.add('objects');

  const filteredInputs = inputTypesAll
    .filter((t) => matches(t.name))
    .map<FilteredType>((type) => ({ type, visibleChildren: null }));
  if (filteredInputs.length) forceSections.add('inputs');

  const filteredEnums = enumTypesAll
    .filter((t) => matches(t.name))
    .map<FilteredType>((type) => ({ type, visibleChildren: null }));
  if (filteredEnums.length) forceSections.add('enums');

  const filteredScalars = scalarTypesAll.filter((t) => matches(t.name));
  if (filteredScalars.length) forceSections.add('scalars');

  const hasAnyMatch =
    filteredObjects.length + filteredInputs.length + filteredEnums.length + filteredScalars.length > 0;

  return {
    queryFields: null,
    mutationFields: null,
    subscriptionFields: null,
    objectTypes: filteredObjects,
    inputTypes: filteredInputs,
    enumTypes: filteredEnums,
    scalarTypes: filteredScalars,
    typeToSection,
    forceExpanded: { sections: forceSections, types: forceTypes },
    hasAnyMatch,
    active: true,
  };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- filterSchema`
Expected: PASS (13 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/schema/filterSchema.ts src/test/filterSchema.test.ts
git commit -m "feat(schema): match object/interface fields as descendants"
```

---

## Task 4: `filterSchema` — descendant matching for INPUT_OBJECT fields and ENUM values

**Files:**
- Modify: `src/renderer/components/schema/filterSchema.ts`
- Modify: `src/test/filterSchema.test.ts`

- [ ] **Step 1: Append failing tests**

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- filterSchema`
Expected: 4 new tests FAIL.

- [ ] **Step 3: Implement input/enum descendant matching**

In `filterSchema.ts`, **replace** the `filteredInputs` and `filteredEnums` blocks with the descent-aware versions:

```ts
  const filteredInputs: FilteredType[] = [];
  for (const type of inputTypesAll) {
    const nameMatch = matches(type.name);
    const inputFields = (type as { inputFields?: ReadonlyArray<IntrospectionInputValue> }).inputFields ?? [];
    const childMatches = matchedNameSet(inputFields);
    if (nameMatch) {
      filteredInputs.push({ type, visibleChildren: null });
      if (childMatches.size > 0) forceTypes.add(type.name);
    } else if (childMatches.size > 0) {
      filteredInputs.push({ type, visibleChildren: childMatches });
      forceTypes.add(type.name);
    }
  }
  if (filteredInputs.length) forceSections.add('inputs');

  const filteredEnums: FilteredType[] = [];
  for (const type of enumTypesAll) {
    const nameMatch = matches(type.name);
    const enumValues = (type as { enumValues?: ReadonlyArray<{ name: string }> }).enumValues ?? [];
    const childMatches = matchedNameSet(enumValues);
    if (nameMatch) {
      filteredEnums.push({ type, visibleChildren: null });
      if (childMatches.size > 0) forceTypes.add(type.name);
    } else if (childMatches.size > 0) {
      filteredEnums.push({ type, visibleChildren: childMatches });
      forceTypes.add(type.name);
    }
  }
  if (filteredEnums.length) forceSections.add('enums');
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- filterSchema`
Expected: PASS (17 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/schema/filterSchema.ts src/test/filterSchema.test.ts
git commit -m "feat(schema): match input fields and enum values as descendants"
```

---

## Task 5: `filterSchema` — root operation field matching (Query/Mutation/Subscription)

**Files:**
- Modify: `src/renderer/components/schema/filterSchema.ts`
- Modify: `src/test/filterSchema.test.ts`

- [ ] **Step 1: Append failing tests**

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- filterSchema`
Expected: 3 new tests FAIL — root field arrays are still `null` in the active branch.

- [ ] **Step 3: Implement root operation filtering**

In `filterSchema.ts` active branch, add before the `return` block:

```ts
  const filterRoot = (
    all: ReadonlyArray<IntrospectionField> | null,
    section: Section,
  ): ReadonlyArray<IntrospectionField> | null => {
    if (all === null) return null;
    const filtered = all.filter((f) => matches(f.name));
    if (filtered.length) forceSections.add(section);
    return filtered;
  };

  const queryFields = filterRoot(queryFieldsAll, 'queries');
  const mutationFields = filterRoot(mutationFieldsAll, 'mutations');
  const subscriptionFields = filterRoot(subscriptionFieldsAll, 'subscriptions');
```

Then in the active-branch `return`, replace the three `null` literals with these variables, and recompute `hasAnyMatch` to include them:

```ts
  const hasAnyMatch =
    (queryFields?.length ?? 0) +
      (mutationFields?.length ?? 0) +
      (subscriptionFields?.length ?? 0) +
      filteredObjects.length +
      filteredInputs.length +
      filteredEnums.length +
      filteredScalars.length > 0;

  return {
    queryFields,
    mutationFields,
    subscriptionFields,
    objectTypes: filteredObjects,
    inputTypes: filteredInputs,
    enumTypes: filteredEnums,
    scalarTypes: filteredScalars,
    typeToSection,
    forceExpanded: { sections: forceSections, types: forceTypes },
    hasAnyMatch,
    active: true,
  };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- filterSchema`
Expected: PASS (20 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/schema/filterSchema.ts src/test/filterSchema.test.ts
git commit -m "feat(schema): filter root operation fields by name"
```

---

## Task 6: `filterSchema` — no-match and case-insensitivity sanity tests

**Files:**
- Modify: `src/test/filterSchema.test.ts`

This task only adds tests confirming behavior already implemented. No production code changes.

- [ ] **Step 1: Append confirmation tests**

```ts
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
```

- [ ] **Step 2: Run tests to verify they pass immediately**

Run: `npm test -- filterSchema`
Expected: PASS (23 tests).

- [ ] **Step 3: Commit**

```bash
git add src/test/filterSchema.test.ts
git commit -m "test(schema): edge case coverage for filterSchema"
```

---

## Task 7: `splitByQuery` helper and `<Highlighted>` component

**Files:**
- Create: `src/renderer/components/schema/highlight.tsx`
- Test: `src/test/highlight.test.ts`

- [ ] **Step 1: Write failing tests**

Create `src/test/highlight.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { splitByQuery } from '@/renderer/components/schema/highlight';

describe('splitByQuery', () => {
  it('returns a single non-match segment when query is empty', () => {
    expect(splitByQuery('User', '')).toEqual([{ text: 'User', match: false }]);
  });

  it('returns a single non-match segment when query is whitespace', () => {
    expect(splitByQuery('User', '   ')).toEqual([{ text: 'User', match: false }]);
  });

  it('returns a single non-match segment when text has no match', () => {
    expect(splitByQuery('Post', 'user')).toEqual([{ text: 'Post', match: false }]);
  });

  it('splits text around a single case-insensitive match', () => {
    expect(splitByQuery('createUser', 'user')).toEqual([
      { text: 'create', match: false },
      { text: 'User', match: true },
    ]);
  });

  it('splits text around multiple matches', () => {
    expect(splitByQuery('userUser', 'user')).toEqual([
      { text: 'user', match: true },
      { text: 'User', match: true },
    ]);
  });

  it('preserves the original casing of matched substrings', () => {
    expect(splitByQuery('UserProfile', 'user')).toEqual([
      { text: 'User', match: true },
      { text: 'Profile', match: false },
    ]);
  });

  it('handles match at the end of the string', () => {
    expect(splitByQuery('myUser', 'user')).toEqual([
      { text: 'my', match: false },
      { text: 'User', match: true },
    ]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- highlight`
Expected: FAIL with `Cannot find module '@/renderer/components/schema/highlight'`.

- [ ] **Step 3: Implement the helper and component**

Create `src/renderer/components/schema/highlight.tsx`:

```tsx
import { Fragment } from 'react';

export interface Segment {
  text: string;
  match: boolean;
}

export function splitByQuery(text: string, query: string): Segment[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) return [{ text, match: false }];

  const lower = text.toLowerCase();
  const segments: Segment[] = [];
  let cursor = 0;
  let idx = lower.indexOf(normalized, cursor);
  while (idx !== -1) {
    if (idx > cursor) segments.push({ text: text.slice(cursor, idx), match: false });
    segments.push({ text: text.slice(idx, idx + normalized.length), match: true });
    cursor = idx + normalized.length;
    idx = lower.indexOf(normalized, cursor);
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments.length > 0 ? segments : [{ text, match: false }];
}

interface Props {
  text: string;
  query: string;
}

export function Highlighted({ text, query }: Props) {
  const segments = splitByQuery(text, query);
  return (
    <>
      {segments.map((seg, i) =>
        seg.match ? (
          <span key={i} className="rounded-sm bg-amber-300/50 dark:bg-amber-500/40">
            {seg.text}
          </span>
        ) : (
          <Fragment key={i}>{seg.text}</Fragment>
        ),
      )}
    </>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- highlight`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/schema/highlight.tsx src/test/highlight.test.ts
git commit -m "feat(schema): add Highlighted component and splitByQuery helper"
```

---

## Task 8: `SchemaSearchInput` component

**Files:**
- Create: `src/renderer/components/schema/SchemaSearchInput.tsx`

No test for this task — purely presentational. It will be exercised manually after wiring in Task 9/10.

- [ ] **Step 1: Create the component**

Create `src/renderer/components/schema/SchemaSearchInput.tsx`:

```tsx
import { Search, X } from 'lucide-react';
import { cn } from '@/renderer/lib/cn';

interface Props {
  value: string;
  onChange: (value: string) => void;
}

export function SchemaSearchInput({ value, onChange }: Props) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-border px-2">
      <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value.length > 0) {
            e.preventDefault();
            onChange('');
          }
        }}
        placeholder="Filter schema…"
        aria-label="Filter schema"
        className={cn(
          'h-full flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground',
        )}
      />
      {value.length > 0 && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear filter"
          title="Clear"
          className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: PASS (no type errors).

- [ ] **Step 3: Commit**

```bash
git add src/renderer/components/schema/SchemaSearchInput.tsx
git commit -m "feat(schema): add SchemaSearchInput component"
```

---

## Task 9: Wire `query` state into `SchemaPanel`

**Files:**
- Modify: `src/renderer/components/schema/SchemaPanel.tsx`

- [ ] **Step 1: Replace the file**

Replace the full contents of `src/renderer/components/schema/SchemaPanel.tsx` with:

```tsx
import { useState } from 'react';
import { Loader2, RefreshCw, X, AlertCircle } from 'lucide-react';
import type { IntrospectionQuery } from 'graphql';
import { SchemaTree } from './SchemaTree';
import { SchemaSearchInput } from './SchemaSearchInput';

interface Props {
  status: 'idle' | 'loading' | 'ready' | 'error';
  introspection?: IntrospectionQuery;
  error?: string;
  onRefresh: () => void;
  onClose: () => void;
}

export function SchemaPanel({ status, introspection, error, onRefresh, onClose }: Props) {
  const [query, setQuery] = useState('');

  return (
    <aside className="flex h-full w-full flex-col bg-background">
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-border px-3 text-xs">
        <span className="font-semibold">Schema</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh schema"
            title="Refresh schema"
            disabled={status === 'loading'}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            {status === 'loading'
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <RefreshCw className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close schema panel"
            title="Close"
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>
      {status === 'ready' && introspection && (
        <SchemaSearchInput value={query} onChange={setQuery} />
      )}
      <div className="flex-1 overflow-auto">
        {status === 'loading' && (
          <div className="flex items-center justify-center gap-2 p-4 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading schema…
          </div>
        )}
        {status === 'error' && error && (
          <div className="flex items-start gap-2 p-3 text-xs">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
            <div className="break-all font-mono text-rose-500">{error}</div>
          </div>
        )}
        {status === 'idle' && (
          <div className="p-3 text-xs text-muted-foreground">Enter a URL to load the schema.</div>
        )}
        {status === 'ready' && introspection && (
          <SchemaTree introspection={introspection} query={query} />
        )}
      </div>
    </aside>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: ERROR — `Property 'query' does not exist on type 'IntrospectionQuery'-prop`. (`SchemaTree` doesn't accept `query` yet.) This is expected; Task 10 fixes it.

- [ ] **Step 3: Do not commit yet**

The build is broken until Task 10 wires the prop on the other side. Leave changes staged but uncommitted; Task 10 will produce one combined commit. Skip the commit step for this task.

---

## Task 10: `SchemaTree` — integrate `filterSchema`, override expansion, highlight, empty state

**Files:**
- Modify: `src/renderer/components/schema/SchemaTree.tsx`

- [ ] **Step 1: Replace the file**

Replace the full contents of `src/renderer/components/schema/SchemaTree.tsx` with:

```tsx
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { IntrospectionQuery, IntrospectionType, IntrospectionField, IntrospectionInputValue, IntrospectionTypeRef } from 'graphql';
import { cn } from '@/renderer/lib/cn';
import { filterSchema, type Section as SectionKey, type FilteredType } from './filterSchema';
import { Highlighted } from './highlight';

interface SchemaNavContextValue {
  isTypeExpanded: (name: string) => boolean;
  setTypeExpanded: (name: string, value: boolean) => void;
  isSectionExpanded: (key: SectionKey) => boolean;
  setSectionExpanded: (key: SectionKey, value: boolean) => void;
  highlightedType: string | null;
  navigateTo: (name: string) => void;
  registerTypeRef: (name: string, el: HTMLElement | null) => void;
  typeToSection: ReadonlyMap<string, SectionKey>;
  query: string;
}

const SchemaNavContext = createContext<SchemaNavContextValue | null>(null);

const useSchemaNav = (): SchemaNavContextValue => {
  const ctx = useContext(SchemaNavContext);
  if (!ctx) throw new Error('SchemaNav context missing');
  return ctx;
};

const HIGHLIGHT_CLASS = 'bg-amber-300/30 dark:bg-amber-500/20';

function TypeRefNode({ typeRef }: { typeRef: IntrospectionTypeRef }) {
  const { navigateTo, typeToSection } = useSchemaNav();
  if (typeRef.kind === 'NON_NULL') {
    return <><TypeRefNode typeRef={typeRef.ofType} />!</>;
  }
  if (typeRef.kind === 'LIST') {
    return <>[<TypeRefNode typeRef={typeRef.ofType} />]</>;
  }
  const name = ('name' in typeRef && typeof typeRef.name === 'string') ? typeRef.name : '?';
  if (!typeToSection.has(name)) {
    return <span>{name}</span>;
  }
  return (
    <button
      type="button"
      onClick={() => navigateTo(name)}
      className="cursor-pointer text-inherit hover:underline"
    >
      {name}
    </button>
  );
}

function ArgsList({ args }: { args: ReadonlyArray<IntrospectionInputValue> }) {
  if (args.length === 0) return null;
  return (
    <span>
      (
      {args.map((a, i) => (
        <span key={a.name}>
          {i > 0 && ', '}
          {a.name}: <TypeRefNode typeRef={a.type} />
        </span>
      ))}
      )
    </span>
  );
}

function FieldRow({ field, depth }: { field: IntrospectionField; depth: number }) {
  const { query } = useSchemaNav();
  return (
    <div
      className="flex items-baseline gap-2 px-2 py-0.5 font-mono text-[11px]"
      style={{ paddingLeft: depth * 12 + 8 }}
    >
      <span className="text-foreground">
        <Highlighted text={field.name} query={query} />
        <ArgsList args={field.args} />
      </span>
      <span className="text-muted-foreground">:</span>
      <span className="text-sky-500">
        <TypeRefNode typeRef={field.type} />
      </span>
    </div>
  );
}

function CollapsibleType({ entry }: { entry: FilteredType }) {
  const { type, visibleChildren } = entry;
  const { isTypeExpanded, setTypeExpanded, highlightedType, registerTypeRef, query } = useSchemaNav();
  const open = isTypeExpanded(type.name);
  const isHighlighted = highlightedType === type.name;

  const setRef = useCallback((el: HTMLDivElement | null) => {
    registerTypeRef(type.name, el);
  }, [type.name, registerTypeRef]);

  const showChild = (name: string) => visibleChildren === null || visibleChildren.has(name);

  const hasFields = (
    (type.kind === 'OBJECT' || type.kind === 'INTERFACE') && Array.isArray(type.fields) && type.fields.length > 0
  ) || (
    type.kind === 'INPUT_OBJECT' && Array.isArray((type as { inputFields?: unknown }).inputFields)
  ) || (
    type.kind === 'ENUM' && Array.isArray((type as { enumValues?: unknown }).enumValues)
  );

  return (
    <div
      ref={setRef}
      className={cn(
        'rounded transition-colors duration-300',
        isHighlighted && HIGHLIGHT_CLASS,
      )}
    >
      <button
        type="button"
        onClick={() => setTypeExpanded(type.name, !open)}
        className="flex w-full items-center gap-1 px-2 py-0.5 text-left font-mono text-[11px] hover:bg-accent"
        disabled={!hasFields}
      >
        {hasFields
          ? (open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)
          : <span className="inline-block w-3" />}
        <span className="text-amber-500">{type.kind.toLowerCase()}</span>
        <span className="text-foreground"><Highlighted text={type.name} query={query} /></span>
      </button>
      {open && (type.kind === 'OBJECT' || type.kind === 'INTERFACE') && type.fields && (
        <div>
          {type.fields.filter((f) => showChild(f.name)).map((f) => <FieldRow key={f.name} field={f} depth={1} />)}
        </div>
      )}
      {open && type.kind === 'INPUT_OBJECT' && (type as { inputFields?: ReadonlyArray<IntrospectionInputValue> }).inputFields && (
        <div>
          {(type as { inputFields: ReadonlyArray<IntrospectionInputValue> }).inputFields
            .filter((f) => showChild(f.name))
            .map((f) => (
              <div key={f.name} className="flex items-baseline gap-2 px-2 py-0.5 font-mono text-[11px]" style={{ paddingLeft: 12 + 8 }}>
                <span><Highlighted text={f.name} query={query} /></span>
                <span className="text-muted-foreground">:</span>
                <span className="text-sky-500"><TypeRefNode typeRef={f.type} /></span>
              </div>
            ))}
        </div>
      )}
      {open && type.kind === 'ENUM' && (type as { enumValues?: ReadonlyArray<{ name: string }> }).enumValues && (
        <div>
          {(type as { enumValues: ReadonlyArray<{ name: string }> }).enumValues
            .filter((v) => showChild(v.name))
            .map((v) => (
              <div key={v.name} className="px-2 py-0.5 font-mono text-[11px] text-violet-500" style={{ paddingLeft: 12 + 8 }}>
                <Highlighted text={v.name} query={query} />
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function ScalarRow({ type }: { type: IntrospectionType }) {
  const { highlightedType, registerTypeRef, query } = useSchemaNav();
  const isHighlighted = highlightedType === type.name;
  const setRef = useCallback((el: HTMLDivElement | null) => {
    registerTypeRef(type.name, el);
  }, [type.name, registerTypeRef]);
  return (
    <div
      ref={setRef}
      className={cn(
        'rounded px-2 py-0.5 font-mono text-[11px] transition-colors duration-300',
        isHighlighted && HIGHLIGHT_CLASS,
      )}
    >
      <span className="text-amber-500">scalar </span>
      <Highlighted text={type.name} query={query} />
    </div>
  );
}

function Section({ sectionKey, title, children }: { sectionKey: SectionKey; title: string; children: React.ReactNode }) {
  const { isSectionExpanded, setSectionExpanded } = useSchemaNav();
  const open = isSectionExpanded(sectionKey);
  return (
    <div className="border-b border-border">
      <button
        type="button"
        onClick={() => setSectionExpanded(sectionKey, !open)}
        className="flex w-full items-center gap-1 px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground hover:bg-accent"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {title}
      </button>
      {open && <div className="pb-1">{children}</div>}
    </div>
  );
}

interface Props {
  introspection: IntrospectionQuery;
  query: string;
}

export function SchemaTree({ introspection, query }: Props) {
  const filtered = useMemo(() => filterSchema(introspection, query), [introspection, query]);
  const {
    queryFields,
    mutationFields,
    subscriptionFields,
    objectTypes,
    inputTypes,
    enumTypes,
    scalarTypes,
    typeToSection,
    forceExpanded,
    hasAnyMatch,
    active,
  } = filtered;

  const [expandedTypes, setExpandedTypes] = useState<Set<string>>(() => new Set());
  const [expandedSections, setExpandedSections] = useState<Set<SectionKey>>(
    () => new Set<SectionKey>(['queries', 'mutations', 'subscriptions', 'objects', 'inputs', 'enums', 'scalars']),
  );
  const [highlightedType, setHighlightedType] = useState<string | null>(null);
  const typeRefsRef = useRef<Map<string, HTMLElement>>(new Map());
  const highlightTimerRef = useRef<number | null>(null);

  const setTypeExpanded = useCallback((name: string, value: boolean) => {
    setExpandedTypes((prev) => {
      if (value === prev.has(name)) return prev;
      const next = new Set(prev);
      if (value) next.add(name); else next.delete(name);
      return next;
    });
  }, []);

  const setSectionExpanded = useCallback((key: SectionKey, value: boolean) => {
    setExpandedSections((prev) => {
      if (value === prev.has(key)) return prev;
      const next = new Set(prev);
      if (value) next.add(key); else next.delete(key);
      return next;
    });
  }, []);

  const isTypeExpanded = useCallback(
    (name: string) =>
      active ? (forceExpanded.types.has(name) || expandedTypes.has(name)) : expandedTypes.has(name),
    [active, forceExpanded, expandedTypes],
  );

  const isSectionExpanded = useCallback(
    (key: SectionKey) =>
      active ? (forceExpanded.sections.has(key) || expandedSections.has(key)) : expandedSections.has(key),
    [active, forceExpanded, expandedSections],
  );

  const registerTypeRef = useCallback((name: string, el: HTMLElement | null) => {
    if (el) typeRefsRef.current.set(name, el);
    else typeRefsRef.current.delete(name);
  }, []);

  const navigateTo = useCallback((name: string) => {
    const sectionKey = typeToSection.get(name);
    if (!sectionKey) return;
    setSectionExpanded(sectionKey, true);
    setTypeExpanded(name, true);

    requestAnimationFrame(() => {
      const el = typeRefsRef.current.get(name);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightedType(name);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedType(null);
      highlightTimerRef.current = null;
    }, 1000);
  }, [typeToSection, setSectionExpanded, setTypeExpanded]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const ctxValue = useMemo<SchemaNavContextValue>(() => ({
    isTypeExpanded,
    setTypeExpanded,
    isSectionExpanded,
    setSectionExpanded,
    highlightedType,
    navigateTo,
    registerTypeRef,
    typeToSection,
    query,
  }), [isTypeExpanded, setTypeExpanded, isSectionExpanded, setSectionExpanded, highlightedType, navigateTo, registerTypeRef, typeToSection, query]);

  if (active && !hasAnyMatch) {
    return (
      <div className="p-3 text-xs text-muted-foreground">
        No matches for "{query.trim()}".
      </div>
    );
  }

  return (
    <SchemaNavContext.Provider value={ctxValue}>
      <div className="text-xs">
        {queryFields && queryFields.length > 0 && (
          <Section sectionKey="queries" title={`Queries (${queryFields.length})`}>
            {queryFields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
          </Section>
        )}
        {mutationFields && mutationFields.length > 0 && (
          <Section sectionKey="mutations" title={`Mutations (${mutationFields.length})`}>
            {mutationFields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
          </Section>
        )}
        {subscriptionFields && subscriptionFields.length > 0 && (
          <Section sectionKey="subscriptions" title={`Subscriptions (${subscriptionFields.length})`}>
            {subscriptionFields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
          </Section>
        )}
        {objectTypes.length > 0 && (
          <Section sectionKey="objects" title={`Types (${objectTypes.length})`}>
            {objectTypes.map((t) => <CollapsibleType key={t.type.name} entry={t} />)}
          </Section>
        )}
        {inputTypes.length > 0 && (
          <Section sectionKey="inputs" title={`Inputs (${inputTypes.length})`}>
            {inputTypes.map((t) => <CollapsibleType key={t.type.name} entry={t} />)}
          </Section>
        )}
        {enumTypes.length > 0 && (
          <Section sectionKey="enums" title={`Enums (${enumTypes.length})`}>
            {enumTypes.map((t) => <CollapsibleType key={t.type.name} entry={t} />)}
          </Section>
        )}
        {scalarTypes.length > 0 && (
          <Section sectionKey="scalars" title={`Scalars (${scalarTypes.length})`}>
            {scalarTypes.map((t) => <ScalarRow key={t.name} type={t} />)}
          </Section>
        )}
      </div>
    </SchemaNavContext.Provider>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS (no errors).

- [ ] **Step 3: Verify all tests still pass**

Run: `npm test`
Expected: PASS (all suites, including pre-existing tests).

- [ ] **Step 4: Manual smoke test**

In a separate terminal:

```bash
npm start
```

Then in the running app:
1. Open a request with a GraphQL URL and toggle the schema panel open. The schema should load.
2. Verify the new "Filter schema…" input is visible directly below the "Schema" header.
3. Type a type name (e.g. `User`, or a name you know exists). Verify:
   - Non-matching sections disappear; matching sections remain.
   - Matching substrings are highlighted in amber inside the visible names.
   - Types whose name didn't match but contain matching fields are auto-expanded and show only the matching fields.
4. Click the `×` clear button: the tree restores to its previous (pre-search) state, including any sections/types you had collapsed before searching.
5. Type a string that matches nothing (e.g. `xyzzy`): verify the empty-state message `No matches for "xyzzy".` appears.
6. Press Esc while focused in the search input: verify it clears the input.
7. Refresh the schema with the refresh button: verify the search input and current query persist (only the schema reloads).

If any of the above does not match, fix before committing.

- [ ] **Step 5: Commit (combined with Task 9 changes)**

```bash
git add src/renderer/components/schema/SchemaPanel.tsx src/renderer/components/schema/SchemaTree.tsx
git commit -m "feat(schema): integrate search filter into schema inspector"
```

---

## Task 11: Final verification

**Files:** (none — verification only)

- [ ] **Step 1: Run the full test suite**

Run: `npm test`
Expected: PASS (all suites).

- [ ] **Step 2: Run lint**

Run: `npm run lint`
Expected: PASS (or no new errors introduced by this branch).

- [ ] **Step 3: Run the TypeScript compiler**

Run: `npx tsc --noEmit`
Expected: PASS (no errors).

- [ ] **Step 4: Confirm the commit history**

Run: `git log --oneline -n 12`
Expected: 9 new commits, in this order (newest first):
- `feat(schema): integrate search filter into schema inspector`
- `feat(schema): add SchemaSearchInput component`
- `feat(schema): add Highlighted component and splitByQuery helper`
- `test(schema): edge case coverage for filterSchema`
- `feat(schema): filter root operation fields by name`
- `feat(schema): match input fields and enum values as descendants`
- `feat(schema): match object/interface fields as descendants`
- `feat(schema): filter types by name match`
- `feat(schema): add filterSchema skeleton with empty-query passthrough`

(Plus the design doc commit from before the plan started.)
