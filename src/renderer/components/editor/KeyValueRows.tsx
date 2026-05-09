import { Trash2, Plus } from 'lucide-react';
import type { KeyValue } from '@/shared/types';
import { VariableTooltip } from '@/renderer/components/ui/VariableTooltip';

interface Props {
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  envVars?: Record<string, string>;
}

const emptyRow = (): KeyValue => ({ key: '', value: '', enabled: true });

export function KeyValueRows({
  rows,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  envVars = {},
}: Props) {
  const replaceAt = (i: number, next: KeyValue) =>
    onChange(rows.map((r, idx) => idx === i ? next : r));
  const removeAt = (i: number) =>
    onChange(rows.filter((_, idx) => idx !== i));
  const append = () =>
    onChange([...rows, emptyRow()]);

  return (
    <div className="space-y-1">
      {rows.length === 0 && (
        <div className="text-xs text-muted-foreground">No entries.</div>
      )}
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => replaceAt(i, { ...row, enabled: e.target.checked })}
            aria-label="enabled"
          />
          <VariableTooltip className="flex-1" text={row.key} vars={envVars}>
            <input
              type="text"
              value={row.key}
              onChange={(e) => replaceAt(i, { ...row, key: e.target.value })}
              placeholder={keyPlaceholder}
              className="h-8 w-full rounded-md border border-border bg-background px-2 font-mono text-xs"
            />
          </VariableTooltip>
          <VariableTooltip className="flex-[2]" text={row.value} vars={envVars}>
            <input
              type="text"
              value={row.value}
              onChange={(e) => replaceAt(i, { ...row, value: e.target.value })}
              placeholder={valuePlaceholder}
              className="h-8 w-full rounded-md border border-border bg-background px-2 font-mono text-xs"
            />
          </VariableTooltip>
          <button
            type="button"
            onClick={() => removeAt(i)}
            aria-label="remove row"
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-rose-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={append}
        className="mt-2 inline-flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Plus className="h-3 w-3" /> Add row
      </button>
    </div>
  );
}
