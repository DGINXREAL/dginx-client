import { useState } from 'react';
import { Dialog } from '@/renderer/components/ui/Dialog';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';
import type { HttpMethod, RequestType } from '@/shared/types';

interface Props { open: boolean; onClose: () => void; parentPath: string }

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

export function NewRequestDialog({ open, onClose, parentPath }: Props) {
  const createRequest = useWorkspaceStore((s) => s.createRequest);
  const [name, setName] = useState('');
  const [type, setType] = useState<RequestType>('http');
  const [method, setMethod] = useState<HttpMethod>('GET');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleClose = () => {
    setName(''); setType('http'); setMethod('GET');
    setError(null); setBusy(false);
    onClose();
  };

  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true); setError(null);
    const r = await createRequest(parentPath, {
      name: name.trim(),
      type,
      method: type === 'http' ? method : undefined,
    });
    setBusy(false);
    if (r.ok) handleClose();
    else setError(r.message);
  };

  return (
    <Dialog open={open} onClose={handleClose} title="New request">
      <div className="space-y-3">
        <div className="flex gap-2">
          <button type="button" onClick={() => setType('http')}
            className={`flex-1 rounded-md border border-border px-3 py-1.5 text-sm ${type === 'http' ? 'bg-accent' : ''}`}>
            HTTP
          </button>
          <button type="button" onClick={() => setType('graphql')}
            className={`flex-1 rounded-md border border-border px-3 py-1.5 text-sm ${type === 'graphql' ? 'bg-accent' : ''}`}>
            GraphQL
          </button>
        </div>
        {type === 'http' && (
          <div>
            <label className="block text-xs font-medium text-muted-foreground">
              Method
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as HttpMethod)}
                className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 text-sm font-normal text-foreground"
              >
                {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          </div>
        )}
        <label className="block text-xs font-medium text-muted-foreground">
          Name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }}
            className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 text-sm font-normal text-foreground"
            placeholder="Login"
          />
        </label>
        {error && <div className="text-xs text-rose-500">{error}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={handleClose}
            className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent">
            Cancel
          </button>
          <button type="button" onClick={() => void submit()} disabled={busy || !name.trim()}
            className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {busy ? 'Creating…' : 'Create'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
