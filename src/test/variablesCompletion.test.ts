import { describe, it, expect } from 'vitest';
import { extractVarDefs, scanCtx } from '@/renderer/components/editor/variablesCompletion';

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
