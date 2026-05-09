import { useEffect, useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { Dialog } from '@/renderer/components/ui/Dialog';
import { api } from '@/renderer/lib/api';
import type { Environment } from '@/shared/types';

interface Props {
  open: boolean;
  onClose: () => void;
  envPath: string;
}

interface Row { key: string; value: string }

const toRows = (vars: Record<string, string>): Row[] =>
  Object.entries(vars).map(([key, value]) => ({ key, value }));

const toMap = (rows: Row[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const r of rows) {
    if (r.key.trim() === '') continue;
    out[r.key] = r.value;
  }
  return out;
};

export function EditEnvironmentDialog({ open, onClose, envPath }: Props) {
  const [env, setEnv] = useState<Environment | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const r = await api.environments.read(envPath);
      if (cancelled) return;
      if (r.ok) {
        setEnv(r.environment);
        setRows(toRows(r.environment.variables));
      } else {
        setError(r.message);
      }
    })();
    return () => { cancelled = true; };
  }, [open, envPath]);

  const handleClose = () => {
    setEnv(null); setRows([]); setError(null); setBusy(false);
    onClose();
  };

  const submit = async () => {
    if (!env) return;
    setBusy(true); setError(null);
    const r = await api.environments.update(envPath, { name: env.name, variables: toMap(rows) });
    setBusy(false);
    if (r.ok) handleClose();
    else setError(r.message);
  };

  return (
    <Dialog open={open} onClose={handleClose} title={env ? `Edit "${env.name}"` : 'Edit environment'}>
      {!env && !error && <div className="text-xs text-muted-foreground">Loading…</div>}
      {error && <div className="text-xs text-rose-500">{error}</div>}
      {env && (
        <div className="space-y-2">
          <div className="space-y-1">
            {rows.length === 0 && (
              <div className="text-xs text-muted-foreground">No variables yet. Add one below.</div>
            )}
            {rows.map((row, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type="text"
                  value={row.key}
                  onChange={(e) => setRows((prev) => prev.map((r, idx) => idx === i ? { ...r, key: e.target.value } : r))}
                  placeholder="key"
                  className="h-8 flex-1 rounded-md border border-border bg-background px-2 font-mono text-xs"
                />
                <input
                  type="text"
                  value={row.value}
                  onChange={(e) => setRows((prev) => prev.map((r, idx) => idx === i ? { ...r, value: e.target.value } : r))}
                  placeholder="value"
                  className="h-8 flex-[2] rounded-md border border-border bg-background px-2 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label="remove"
                  className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, { key: '', value: '' }])}
              className="mt-2 inline-flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Plus className="h-3 w-3" /> Add variable
            </button>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={handleClose}
              className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent">
              Cancel
            </button>
            <button type="button" onClick={() => void submit()} disabled={busy}
              className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
