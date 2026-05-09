import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { IntrospectionQuery, IntrospectionType, IntrospectionField, IntrospectionInputValue, IntrospectionTypeRef } from 'graphql';
import { cn } from '@/renderer/lib/cn';

type SectionKey = 'queries' | 'mutations' | 'subscriptions' | 'objects' | 'inputs' | 'enums' | 'scalars';

interface SchemaNavContextValue {
  expandedTypes: Set<string>;
  setTypeExpanded: (name: string, value: boolean) => void;
  expandedSections: Set<SectionKey>;
  setSectionExpanded: (key: SectionKey, value: boolean) => void;
  highlightedType: string | null;
  navigateTo: (name: string) => void;
  registerTypeRef: (name: string, el: HTMLElement | null) => void;
  typeToSection: Map<string, SectionKey>;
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
  return (
    <div
      className="flex items-baseline gap-2 px-2 py-0.5 font-mono text-[11px]"
      style={{ paddingLeft: depth * 12 + 8 }}
    >
      <span className="text-foreground">
        {field.name}
        <ArgsList args={field.args} />
      </span>
      <span className="text-muted-foreground">:</span>
      <span className="text-sky-500">
        <TypeRefNode typeRef={field.type} />
      </span>
    </div>
  );
}

function CollapsibleType({ type }: { type: IntrospectionType }) {
  const { expandedTypes, setTypeExpanded, highlightedType, registerTypeRef } = useSchemaNav();
  const open = expandedTypes.has(type.name);
  const isHighlighted = highlightedType === type.name;

  const setRef = useCallback((el: HTMLDivElement | null) => {
    registerTypeRef(type.name, el);
  }, [type.name, registerTypeRef]);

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
        <span className="text-foreground">{type.name}</span>
      </button>
      {open && (type.kind === 'OBJECT' || type.kind === 'INTERFACE') && type.fields && (
        <div>
          {type.fields.map((f) => <FieldRow key={f.name} field={f} depth={1} />)}
        </div>
      )}
      {open && type.kind === 'INPUT_OBJECT' && (type as { inputFields?: ReadonlyArray<IntrospectionInputValue> }).inputFields && (
        <div>
          {(type as { inputFields: ReadonlyArray<IntrospectionInputValue> }).inputFields.map((f) => (
            <div key={f.name} className="flex items-baseline gap-2 px-2 py-0.5 font-mono text-[11px]" style={{ paddingLeft: 12 + 8 }}>
              <span>{f.name}</span>
              <span className="text-muted-foreground">:</span>
              <span className="text-sky-500"><TypeRefNode typeRef={f.type} /></span>
            </div>
          ))}
        </div>
      )}
      {open && type.kind === 'ENUM' && (type as { enumValues?: ReadonlyArray<{ name: string }> }).enumValues && (
        <div>
          {(type as { enumValues: ReadonlyArray<{ name: string }> }).enumValues.map((v) => (
            <div key={v.name} className="px-2 py-0.5 font-mono text-[11px] text-violet-500" style={{ paddingLeft: 12 + 8 }}>
              {v.name}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ScalarRow({ type }: { type: IntrospectionType }) {
  const { highlightedType, registerTypeRef } = useSchemaNav();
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
      {type.name}
    </div>
  );
}

function Section({ sectionKey, title, children }: { sectionKey: SectionKey; title: string; children: React.ReactNode }) {
  const { expandedSections, setSectionExpanded } = useSchemaNav();
  const open = expandedSections.has(sectionKey);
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
}

export function SchemaTree({ introspection }: Props) {
  const schema = introspection.__schema;

  const derived = useMemo(() => {
    const queryName = schema.queryType?.name;
    const mutationName = schema.mutationType?.name;
    const subscriptionName = schema.subscriptionType?.name;

    const findType = (name: string | undefined) =>
      name ? schema.types.find((t) => t.name === name) : undefined;

    const queryType = findType(queryName);
    const mutationType = findType(mutationName);
    const subscriptionType = findType(subscriptionName);

    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

    const sortedFields = (t: IntrospectionType | undefined): ReadonlyArray<IntrospectionField> | null =>
      t?.kind === 'OBJECT' && t.fields ? [...t.fields].sort(byName) : null;

    const queryFields = sortedFields(queryType);
    const mutationFields = sortedFields(mutationType);
    const subscriptionFields = sortedFields(subscriptionType);

    const userTypes = schema.types.filter(
      (t) =>
        !t.name.startsWith('__') &&
        t.name !== queryName &&
        t.name !== mutationName &&
        t.name !== subscriptionName,
    );
    const objectTypes = userTypes.filter((t) => t.kind === 'OBJECT' || t.kind === 'INTERFACE' || t.kind === 'UNION').sort(byName);
    const inputTypes = userTypes.filter((t) => t.kind === 'INPUT_OBJECT').sort(byName);
    const enumTypes = userTypes.filter((t) => t.kind === 'ENUM').sort(byName);
    const scalarTypes = userTypes.filter((t) => t.kind === 'SCALAR').sort(byName);

    const typeToSection = new Map<string, SectionKey>();
    objectTypes.forEach((t) => typeToSection.set(t.name, 'objects'));
    inputTypes.forEach((t) => typeToSection.set(t.name, 'inputs'));
    enumTypes.forEach((t) => typeToSection.set(t.name, 'enums'));
    scalarTypes.forEach((t) => typeToSection.set(t.name, 'scalars'));

    return { queryFields, mutationFields, subscriptionFields, objectTypes, inputTypes, enumTypes, scalarTypes, typeToSection };
  }, [schema]);

  const { queryFields, mutationFields, subscriptionFields, objectTypes, inputTypes, enumTypes, scalarTypes, typeToSection } = derived;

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
    expandedTypes,
    setTypeExpanded,
    expandedSections,
    setSectionExpanded,
    highlightedType,
    navigateTo,
    registerTypeRef,
    typeToSection,
  }), [expandedTypes, setTypeExpanded, expandedSections, setSectionExpanded, highlightedType, navigateTo, registerTypeRef, typeToSection]);

  return (
    <SchemaNavContext.Provider value={ctxValue}>
      <div className="text-xs">
        {queryFields && (
          <Section sectionKey="queries" title={`Queries (${queryFields.length})`}>
            {queryFields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
          </Section>
        )}
        {mutationFields && (
          <Section sectionKey="mutations" title={`Mutations (${mutationFields.length})`}>
            {mutationFields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
          </Section>
        )}
        {subscriptionFields && (
          <Section sectionKey="subscriptions" title={`Subscriptions (${subscriptionFields.length})`}>
            {subscriptionFields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
          </Section>
        )}
        {objectTypes.length > 0 && (
          <Section sectionKey="objects" title={`Types (${objectTypes.length})`}>
            {objectTypes.map((t) => <CollapsibleType key={t.name} type={t} />)}
          </Section>
        )}
        {inputTypes.length > 0 && (
          <Section sectionKey="inputs" title={`Inputs (${inputTypes.length})`}>
            {inputTypes.map((t) => <CollapsibleType key={t.name} type={t} />)}
          </Section>
        )}
        {enumTypes.length > 0 && (
          <Section sectionKey="enums" title={`Enums (${enumTypes.length})`}>
            {enumTypes.map((t) => <CollapsibleType key={t.name} type={t} />)}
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
