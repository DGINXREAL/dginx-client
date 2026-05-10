import { describe, it, expect } from 'vitest';
import { extractVarDefs } from '@/renderer/components/editor/variablesCompletion';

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
