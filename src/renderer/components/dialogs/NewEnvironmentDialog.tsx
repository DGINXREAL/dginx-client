import { useState } from 'react';
import { Dialog } from '@/renderer/components/ui/Dialog';
import { api } from '@/renderer/lib/api';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';

interface Props { open: boolean; onClose: () => void; projectPath: string }

export function NewEnvironmentDialog({ open, onClose, projectPath }: Props) {
  const refresh = useWorkspaceStore((s) => s.refresh);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleClose = () => {
    setName(''); setError(null); setBusy(false);
    onClose();
  };

  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true); setError(null);
    const r = await api.environments.create(projectPath, name.trim());
    setBusy(false);
    if (r.ok) {
      await refresh();
      handleClose();
    } else {
      setError(r.message);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} title="New environment">
      <div className="space-y-3">
        <label className="block text-xs font-medium text-muted-foreground">
          Environment name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }}
            className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 text-sm font-normal text-foreground"
            placeholder="dev"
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
