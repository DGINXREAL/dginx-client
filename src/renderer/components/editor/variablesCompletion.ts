import { parse, type DocumentNode, type TypeNode, GraphQLEnumType, type GraphQLSchema } from 'graphql';

export interface VarDef {
  name: string;
  typeName: string;
  nonNull: boolean;
  isList: boolean;
  listInnerNonNull: boolean;
}

export type ScanCtx =
  | { kind: 'top-key'; existingKeys: Set<string> }
  | { kind: 'value'; varName: string }
  | { kind: 'other' };

export interface VarCompletion { label: string; detail: string; apply: string }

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

interface Frame { container: '{' | '['; lastKey: string | null; afterColon: boolean; keys: Set<string> }

export function scanCtx(doc: string, pos: number): ScanCtx {
  const stack: Frame[] = [];
  let inString = false;
  let stringStart = -1;
  let lastStringStart = -1;
  let lastStringEnd = -1;
  let stringIsValue = false;

  const top = (): Frame | undefined => stack[stack.length - 1];

  for (let i = 0; i < pos; i++) {
    const ch = doc[i];
    if (inString) {
      if (ch === '\\') { i++; continue; }
      if (ch === '"') {
        inString = false;
        lastStringStart = stringStart;
        lastStringEnd = i;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      stringStart = i;
      stringIsValue = top()?.afterColon ?? false;
      continue;
    }
    if (ch === '{' || ch === '[') {
      stack.push({ container: ch, lastKey: null, afterColon: false, keys: new Set() });
      continue;
    }
    if (ch === '}' || ch === ']') {
      stack.pop();
      continue;
    }
    if (ch === ':') {
      const f = top();
      if (f && f.container === '{') {
        f.afterColon = true;
        if (lastStringStart >= 0 && lastStringEnd >= 0) {
          f.lastKey = doc.slice(lastStringStart + 1, lastStringEnd);
        }
      }
      continue;
    }
    if (ch === ',') {
      const f = top();
      if (f) {
        if (f.container === '{' && f.lastKey !== null) f.keys.add(f.lastKey);
        f.afterColon = false;
        f.lastKey = null;
      }
      continue;
    }
  }

  // If cursor is inside an unclosed string and that string is a value, it's 'other'
  if (inString && stringIsValue) return { kind: 'other' };

  if (stack.length === 0) return { kind: 'top-key', existingKeys: new Set() };
  if (stack.length > 1) return { kind: 'other' };
  const f = stack[0];
  if (f.container !== '{') return { kind: 'other' };

  if (f.afterColon) {
    if (f.lastKey === null) return { kind: 'other' };
    // If still in string and it's a value, return 'other'
    if (inString && stringIsValue) return { kind: 'other' };
    return { kind: 'value', varName: f.lastKey };
  }
  return { kind: 'top-key', existingKeys: f.keys };
}

const prettyType = (def: VarDef): string => {
  let s = def.typeName;
  if (def.isList) s = `[${s}${def.listInnerNonNull ? '!' : ''}]`;
  if (def.nonNull) s = `${s}!`;
  return s;
};

const SCALAR_DEFAULTS: Record<string, string> = {
  Int: '0',
  Float: '0',
  String: '""',
  ID: '""',
  Boolean: 'false',
};

const defaultValueLiteral = (def: VarDef, schema?: GraphQLSchema): string => {
  if (def.isList) return '[]';
  if (schema) {
    const t = schema.getType(def.typeName);
    if (t instanceof GraphQLEnumType) {
      const first = t.getValues()[0];
      return first ? JSON.stringify(first.name) : 'null';
    }
    if (t && 'getFields' in t && typeof (t as { getFields: unknown }).getFields === 'function') {
      return '{}';
    }
  }
  const scalar = SCALAR_DEFAULTS[def.typeName];
  if (scalar !== undefined) return scalar;
  return def.nonNull ? '{}' : 'null';
};

export function buildVarsCompletions(
  ctx: ScanCtx,
  defs: VarDef[],
  schema: GraphQLSchema | undefined,
): VarCompletion[] {
  if (ctx.kind === 'other') return [];
  if (ctx.kind === 'top-key') {
    return defs
      .filter((d) => !ctx.existingKeys.has(d.name))
      .map((d) => ({
        label: d.name,
        detail: prettyType(d),
        apply: `"${d.name}": ${defaultValueLiteral(d, schema)}`,
      }));
  }
  // value
  const def = defs.find((d) => d.name === ctx.varName);
  if (!def) return [];
  if (def.typeName === 'Boolean') {
    return [
      { label: 'true', detail: 'Boolean', apply: 'true' },
      { label: 'false', detail: 'Boolean', apply: 'false' },
    ];
  }
  if (!schema) return [];
  const t = schema.getType(def.typeName);
  if (t instanceof GraphQLEnumType) {
    return t.getValues().map((v) => ({
      label: v.name,
      detail: def.typeName,
      apply: JSON.stringify(v.name),
    }));
  }
  return [];
}

import type { CompletionContext, CompletionResult, CompletionSource } from '@codemirror/autocomplete';

export function buildVariablesCompletionSource(
  getQuery: () => string,
  getSchema: () => GraphQLSchema | undefined,
): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const query = getQuery();
    const defs = extractVarDefs(query);
    if (!defs) return null;

    const ctx = scanCtx(context.state.doc.toString(), context.pos);
    const completions = buildVarsCompletions(ctx, defs, getSchema());
    if (completions.length === 0) return null;

    const word = context.matchBefore(/"?\w*/);
    const from = word ? word.from : context.pos;

    return {
      from,
      to: context.pos,
      validFor: /^"?\w*$/,
      options: completions.map((c) => ({
        label: c.label,
        detail: c.detail,
        apply: c.apply,
        type: ctx.kind === 'top-key' ? 'property' : 'enum',
      })),
    };
  };
}
