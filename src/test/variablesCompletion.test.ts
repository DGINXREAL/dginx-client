import { describe, it, expect } from 'vitest';
import { extractVarDefs, scanCtx, buildVarsCompletions } from '@/renderer/components/editor/variablesCompletion';
import { buildSchema } from 'graphql';

describe('extractVarDefs', () => {
  it('returns null when query does not parse', () => {
    expect(extractVarDefs('query {{{')).toBeNull();
  });

  it('returns empty array when no variables', () => {
    expect(extractVarDefs('query Q { me { id } }')).toEqual([]);
  });

  it('extracts simple scalars with nullability', () => {
    const defs = extractVarDefs('query Q($id: ID!, $name: String) { me { id } }');
    expect(defs).toEqual([
      { name: 'id', typeName: 'ID', nonNull: true, isList: false, listInnerNonNull: false },
      { name: 'name', typeName: 'String', nonNull: false, isList: false, listInnerNonNull: false },
    ]);
  });

  it('extracts list types with inner nullability', () => {
    const defs = extractVarDefs('query Q($tags: [String!]!) { x }');
    expect(defs).toEqual([
      { name: 'tags', typeName: 'String', nonNull: true, isList: true, listInnerNonNull: true },
    ]);
  });

  it('unions variable definitions across multiple operations', () => {
    const defs = extractVarDefs('query A($a: Int) { x } query B($b: String) { y }');
    expect(defs?.map((d) => d.name)).toEqual(['a', 'b']);
  });

  it('memoizes on identical query string', () => {
    const q = 'query Q($id: ID!) { x }';
    const a = extractVarDefs(q);
    const b = extractVarDefs(q);
    expect(a).toBe(b);
  });
});

describe('scanCtx', () => {
  const at = (s: string) => {
    const pos = s.indexOf('|');
    return scanCtx(s.replace('|', ''), pos);
  };

  it('top-key in empty object', () => {
    expect(at('{|}')).toEqual({ kind: 'top-key', existingKeys: new Set() });
  });

  it('top-key after comma collects existing keys', () => {
    expect(at('{ "id": 1, |}')).toEqual({ kind: 'top-key', existingKeys: new Set(['id']) });
  });

  it('top-key replacing partial token excludes current word', () => {
    expect(at('{ "id": 1, "fi|"}')).toEqual({ kind: 'top-key', existingKeys: new Set(['id']) });
  });

  it('value after colon', () => {
    expect(at('{ "id": |}')).toEqual({ kind: 'value', varName: 'id' });
  });

  it('inside string value is "other"', () => {
    expect(at('{ "name": "ann|"}').kind).toBe('other');
  });

  it('nested object is "other"', () => {
    expect(at('{ "filter": { "name": |}}').kind).toBe('other');
  });

  it('inside array is "other"', () => {
    expect(at('{ "tags": [|]}').kind).toBe('other');
  });

  it('empty document is top-key', () => {
    expect(at('|')).toEqual({ kind: 'top-key', existingKeys: new Set() });
  });
});

const fixtureSchema = buildSchema(`
  enum Role { ADMIN MEMBER GUEST }
  input UserFilter { name: String, role: Role }
  type Query {
    users(role: Role!, filter: UserFilter, ids: [ID!]!, active: Boolean): [String]
  }
`);

describe('buildVarsCompletions', () => {
  it('top-key suggests missing vars with type-derived defaults', () => {
    const defs = extractVarDefs('query Q($id: ID!, $count: Int, $on: Boolean!) { x }')!;
    const out = buildVarsCompletions(
      { kind: 'top-key', existingKeys: new Set() },
      defs,
      fixtureSchema,
    );
    expect(out.map((c) => ({ label: c.label, apply: c.apply }))).toEqual([
      { label: 'id', apply: '"id": ""' },
      { label: 'count', apply: '"count": 0' },
      { label: 'on', apply: '"on": false' },
    ]);
  });

  it('top-key omits already-present keys', () => {
    const defs = extractVarDefs('query Q($id: ID!, $name: String) { x }')!;
    const out = buildVarsCompletions(
      { kind: 'top-key', existingKeys: new Set(['id']) },
      defs,
      fixtureSchema,
    );
    expect(out.map((c) => c.label)).toEqual(['name']);
  });

  it('top-key default for list is []', () => {
    const defs = extractVarDefs('query Q($ids: [ID!]!) { x }')!;
    const [c] = buildVarsCompletions({ kind: 'top-key', existingKeys: new Set() }, defs, fixtureSchema);
    expect(c.apply).toBe('"ids": []');
  });

  it('top-key default for input object is {}', () => {
    const defs = extractVarDefs('query Q($filter: UserFilter) { x }')!;
    const [c] = buildVarsCompletions({ kind: 'top-key', existingKeys: new Set() }, defs, fixtureSchema);
    expect(c.apply).toBe('"filter": {}');
  });

  it('top-key default for enum is first enum value as JSON string', () => {
    const defs = extractVarDefs('query Q($role: Role!) { x }')!;
    const [c] = buildVarsCompletions({ kind: 'top-key', existingKeys: new Set() }, defs, fixtureSchema);
    expect(c.apply).toBe('"role": "ADMIN"');
  });

  it('value position for enum returns enum members', () => {
    const defs = extractVarDefs('query Q($role: Role!) { x }')!;
    const out = buildVarsCompletions({ kind: 'value', varName: 'role' }, defs, fixtureSchema);
    expect(out.map((c) => c.apply)).toEqual(['"ADMIN"', '"MEMBER"', '"GUEST"']);
  });

  it('value position for boolean returns true/false', () => {
    const defs = extractVarDefs('query Q($active: Boolean) { x }')!;
    const out = buildVarsCompletions({ kind: 'value', varName: 'active' }, defs, fixtureSchema);
    expect(out.map((c) => c.apply)).toEqual(['true', 'false']);
  });

  it('value position for unknown var returns nothing', () => {
    const defs = extractVarDefs('query Q($id: ID!) { x }')!;
    expect(buildVarsCompletions({ kind: 'value', varName: 'missing' }, defs, fixtureSchema)).toEqual([]);
  });

  it('value position without schema returns booleans only', () => {
    const defs = extractVarDefs('query Q($active: Boolean, $role: Role) { x }')!;
    expect(buildVarsCompletions({ kind: 'value', varName: 'active' }, defs, undefined)
      .map((c) => c.apply)).toEqual(['true', 'false']);
    expect(buildVarsCompletions({ kind: 'value', varName: 'role' }, defs, undefined)).toEqual([]);
  });
});

import type { CompletionContext } from '@codemirror/autocomplete';
import { buildVariablesCompletionSource } from '@/renderer/components/editor/variablesCompletion';
import { EditorState } from '@codemirror/state';

const makeCtx = (doc: string, pos: number, explicit = true): CompletionContext => {
  const state = EditorState.create({ doc });
  return {
    state,
    pos,
    explicit,
    matchBefore: (re: RegExp) => {
      const line = state.doc.lineAt(pos);
      const slice = state.doc.sliceString(line.from, pos);
      const match = re.exec(slice);
      if (!match) return null;
      const from = line.from + slice.lastIndexOf(match[0]);
      return { from, to: pos, text: match[0] };
    },
    tokenBefore: () => null,
    aborted: false,
  } as unknown as CompletionContext;
};

describe('buildVariablesCompletionSource', () => {
  it('returns null when query does not parse', () => {
    const src = buildVariablesCompletionSource(() => '{{{', () => undefined);
    expect(src(makeCtx('{ "|" }', 3))).toBeNull();
  });

  it('returns null when no completions apply', () => {
    const src = buildVariablesCompletionSource(
      () => 'query Q($id: ID!) { x }',
      () => undefined,
    );
    const result = src(makeCtx('{ "id": "ann|"', 12));
    // inside string value → "other" → no completions
    expect(result).toBeNull();
  });

  it('returns completions at top-key position', () => {
    const src = buildVariablesCompletionSource(
      () => 'query Q($id: ID!) { x }',
      () => undefined,
    );
    const result = src(makeCtx('{|}', 1));
    expect(result).not.toBeNull();
    expect(result).not.toBeInstanceOf(Promise);
    if (result && typeof result === 'object' && 'options' in result) {
      expect((result.options as Array<{ label: string }>).map((o) => o.label)).toEqual(['id']);
    }
  });
});
