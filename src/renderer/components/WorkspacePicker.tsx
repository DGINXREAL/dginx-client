import { FolderPlus, AlertCircle } from 'lucide-react';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';

export function WorkspacePicker() {
  const status = useWorkspaceStore((s) => s.status);
  const error = useWorkspaceStore((s) => s.error);
  const pickAndOpen = useWorkspaceStore((s) => s.pickAndOpen);

  return (
    <div className="flex h-full items-center justify-center bg-background">
      <div className="w-full max-w-md p-8">
        <div className="mb-6 flex items-center gap-3">
          <FolderPlus className="h-6 w-6 text-foreground" />
          <h1 className="text-xl font-semibold">Open or create a workspace</h1>
        </div>
        <p className="mb-6 text-sm text-muted-foreground">
          A workspace is a folder on disk that holds your projects. Pick an
          empty folder to start fresh, or an existing dginxClient workspace to
          open it.
        </p>
        <button
          type="button"
          onClick={() => void pickAndOpen()}
          disabled={status === 'loading'}
          className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {status === 'loading' ? 'Opening…' : 'Choose folder'}
        </button>
        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-md border border-border p-3 text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
            <div>
              <div className="font-medium">{labelFor(error.kind)}</div>
              <div className="text-muted-foreground">{error.message}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const labelFor = (kind: 'cancelled' | 'not-empty' | 'not-found' | 'invalid' | 'permission'): string => {
  switch (kind) {
    case 'not-empty': return 'Folder is not empty';
    case 'not-found': return 'Folder not found';
    case 'invalid':   return 'Folder is not a valid workspace';
    case 'permission':return 'Permission denied';
    case 'cancelled': return 'Cancelled';
  }
};
