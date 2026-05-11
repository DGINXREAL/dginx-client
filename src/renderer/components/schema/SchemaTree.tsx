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
  ) || (
    type.kind === 'UNION'
      && Array.isArray((type as { possibleTypes?: unknown }).possibleTypes)
      && (type as { possibleTypes: ReadonlyArray<unknown> }).possibleTypes.length > 0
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
      {open && type.kind === 'UNION' && (type as { possibleTypes?: ReadonlyArray<IntrospectionTypeRef> }).possibleTypes && (
        <div>
          {(type as { possibleTypes: ReadonlyArray<IntrospectionTypeRef> }).possibleTypes
            .filter((pt) => 'name' in pt && typeof pt.name === 'string' && showChild(pt.name))
            .map((pt) => {
              const name = ('name' in pt && typeof pt.name === 'string') ? pt.name : '?';
              return (
                <div
                  key={name}
                  className="flex items-baseline gap-2 px-2 py-0.5 font-mono text-[11px]"
                  style={{ paddingLeft: 12 + 8 }}
                >
                  <span className="text-muted-foreground">|</span>
                  <span className="text-sky-500"><TypeRefNode typeRef={pt} /></span>
                </div>
              );
            })}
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

  const normalizedQuery = query.trim().toLowerCase();

  const isTypeExpanded = useCallback(
    (name: string) =>
      active
        ? (forceExpanded.types.has(name)
            || name.toLowerCase().includes(normalizedQuery)
            || expandedTypes.has(name))
        : expandedTypes.has(name),
    [active, forceExpanded, expandedTypes, normalizedQuery],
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
