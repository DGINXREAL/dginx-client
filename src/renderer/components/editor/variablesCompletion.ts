import { parse, type DocumentNode, type TypeNode } from 'graphql';

export interface VarDef {
  name: string;
  typeName: string;
  nonNull: boolean;
  isList: boolean;
  listInnerNonNull: boolean;
}

const flattenType = (t: TypeNode): { typeName: string; nonNull: boolean; isList: boolean; listInnerNonNull: boolean } => {
  let nonNull = false;
  let isList = false;
  let listInnerNonNull = false;
  let cur: TypeNode = t;
  if (cur.kind === 'NonNullType') { nonNull = true; cur = cur.type; }
  if (cur.kind === 'ListType') {
    isList = true;
    let inner: TypeNode = cur.type;
    if (inner.kind === 'NonNullType') { listInnerNonNull = true; inner = inner.type; }
    if (inner.kind === 'NamedType') return { typeName: inner.name.value, nonNull, isList, listInnerNonNull };
    return { typeName: 'Unknown', nonNull, isList, listInnerNonNull };
  }
  if (cur.kind === 'NamedType') return { typeName: cur.name.value, nonNull, isList, listInnerNonNull };
  return { typeName: 'Unknown', nonNull, isList, listInnerNonNull };
};

const cache: { q: string; defs: VarDef[] | null } = { q: ' ', defs: null };

export function extractVarDefs(query: string): VarDef[] | null {
  if (cache.q === query) return cache.defs;
  let doc: DocumentNode;
  try { doc = parse(query); } catch { cache.q = query; cache.defs = null; return null; }
  const defs: VarDef[] = [];
  const seen = new Set<string>();
  for (const def of doc.definitions) {
    if (def.kind !== 'OperationDefinition' || !def.variableDefinitions) continue;
    for (const v of def.variableDefinitions) {
      const name = v.variable.name.value;
      if (seen.has(name)) continue;
      seen.add(name);
      const t = flattenType(v.type);
      defs.push({ name, ...t });
    }
  }
  cache.q = query;
  cache.defs = defs;
  return defs;
}
