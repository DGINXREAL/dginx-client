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
