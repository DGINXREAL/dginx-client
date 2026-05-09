import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { IntrospectionQuery, IntrospectionType, IntrospectionField, IntrospectionInputValue, IntrospectionTypeRef } from 'graphql';

const renderTypeRef = (ref: IntrospectionTypeRef): string => {
  switch (ref.kind) {
    case 'NON_NULL':
      return `${renderTypeRef(ref.ofType)}!`;
    case 'LIST':
      return `[${renderTypeRef(ref.ofType)}]`;
    default:
      return ('name' in ref && typeof ref.name === 'string') ? ref.name : '?';
  }
};

const renderArgs = (args: ReadonlyArray<IntrospectionInputValue>): string => {
  if (args.length === 0) return '';
  return '(' + args.map((a) => `${a.name}: ${renderTypeRef(a.type)}`).join(', ') + ')';
};

function FieldRow({ field, depth }: { field: IntrospectionField; depth: number }) {
  return (
    <div
      className="flex items-baseline gap-2 px-2 py-0.5 font-mono text-[11px]"
      style={{ paddingLeft: depth * 12 + 8 }}
    >
      <span className="text-foreground">{field.name}{renderArgs(field.args)}</span>
      <span className="text-muted-foreground">:</span>
      <span className="text-sky-500">{renderTypeRef(field.type)}</span>
    </div>
  );
}

function CollapsibleType({ type }: { type: IntrospectionType }) {
  const [open, setOpen] = useState(false);
  const hasFields = (
    (type.kind === 'OBJECT' || type.kind === 'INTERFACE') && Array.isArray(type.fields) && type.fields.length > 0
  ) || (
    type.kind === 'INPUT_OBJECT' && Array.isArray((type as { inputFields?: unknown }).inputFields)
  ) || (
    type.kind === 'ENUM' && Array.isArray((type as { enumValues?: unknown }).enumValues)
  );

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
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
              <span className="text-sky-500">{renderTypeRef(f.type)}</span>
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="border-b border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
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

  const queryName = schema.queryType?.name;
  const mutationName = schema.mutationType?.name;
  const subscriptionName = schema.subscriptionType?.name;

  const findType = (name: string | undefined) =>
    name ? schema.types.find((t) => t.name === name) : undefined;

  const queryType = findType(queryName);
  const mutationType = findType(mutationName);
  const subscriptionType = findType(subscriptionName);

  const userTypes = schema.types.filter(
    (t) =>
      !t.name.startsWith('__') &&
      t.name !== queryName &&
      t.name !== mutationName &&
      t.name !== subscriptionName,
  );
  const objectTypes = userTypes.filter((t) => t.kind === 'OBJECT' || t.kind === 'INTERFACE' || t.kind === 'UNION');
  const inputTypes = userTypes.filter((t) => t.kind === 'INPUT_OBJECT');
  const enumTypes = userTypes.filter((t) => t.kind === 'ENUM');
  const scalarTypes = userTypes.filter((t) => t.kind === 'SCALAR');

  return (
    <div className="text-xs">
      {queryType?.kind === 'OBJECT' && queryType.fields && (
        <Section title={`Queries (${queryType.fields.length})`}>
          {queryType.fields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
        </Section>
      )}
      {mutationType?.kind === 'OBJECT' && mutationType.fields && (
        <Section title={`Mutations (${mutationType.fields.length})`}>
          {mutationType.fields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
        </Section>
      )}
      {subscriptionType?.kind === 'OBJECT' && subscriptionType.fields && (
        <Section title={`Subscriptions (${subscriptionType.fields.length})`}>
          {subscriptionType.fields.map((f) => <FieldRow key={f.name} field={f} depth={0} />)}
        </Section>
      )}
      {objectTypes.length > 0 && (
        <Section title={`Types (${objectTypes.length})`}>
          {objectTypes.map((t) => <CollapsibleType key={t.name} type={t} />)}
        </Section>
      )}
      {inputTypes.length > 0 && (
        <Section title={`Inputs (${inputTypes.length})`}>
          {inputTypes.map((t) => <CollapsibleType key={t.name} type={t} />)}
        </Section>
      )}
      {enumTypes.length > 0 && (
        <Section title={`Enums (${enumTypes.length})`}>
          {enumTypes.map((t) => <CollapsibleType key={t.name} type={t} />)}
        </Section>
      )}
      {scalarTypes.length > 0 && (
        <Section title={`Scalars (${scalarTypes.length})`}>
          {scalarTypes.map((t) => (
            <div key={t.name} className="px-2 py-0.5 font-mono text-[11px]">
              <span className="text-amber-500">scalar </span>
              {t.name}
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}
