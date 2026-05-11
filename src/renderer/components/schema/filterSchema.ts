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

  const filteredScalars = scalarTypesAll.filter((t) => matches(t.name));
  if (filteredScalars.length) forceSections.add('scalars');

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
}
