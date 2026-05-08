import { useState } from 'react';
import { Dialog } from '@/renderer/components/ui/Dialog';

interface Props {
  open: boolean;
  onClose: () => void;
  entity: 'project' | 'folder' | 'request';
  name: string;
  onConfirm: () => Promise<{ ok: boolean; message?: string }>;
}

export function ConfirmDeleteDialog({ open, onClose, entity, name, onConfirm }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleClose = () => {
    setError(null); setBusy(false);
    onClose();
  };

  const submit = async () => {
    setBusy(true); setError(null);
    const r = await onConfirm();
    setBusy(false);
    if (r.ok) handleClose();
    else setError(r.message ?? 'Delete failed');
  };

  return (
    <Dialog open={open} onClose={handleClose} title={`Delete ${entity}`}>
      <div className="space-y-3">
        <p className="text-sm">
          Delete the {entity} <span className="font-mono">{name}</span>?
          {entity !== 'request' && ' This also removes everything inside.'}
        </p>
        {error && <div className="text-xs text-rose-500">{error}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={handleClose}
            className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent">
            Cancel
          </button>
          <button type="button" onClick={() => void submit()} disabled={busy}
            className="h-9 rounded-md bg-rose-500 px-3 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
