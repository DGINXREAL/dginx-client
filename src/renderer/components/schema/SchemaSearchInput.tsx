import { Search, X } from 'lucide-react';
import { cn } from '@/renderer/lib/cn';

interface Props {
  value: string;
  onChange: (value: string) => void;
}

export function SchemaSearchInput({ value, onChange }: Props) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-border px-2">
      <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value.length > 0) {
            e.preventDefault();
            onChange('');
          }
        }}
        placeholder="Filter schema…"
        aria-label="Filter schema"
        className={cn(
          'h-full flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground',
        )}
      />
      {value.length > 0 && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear filter"
          title="Clear"
          className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
