import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';
import { ProjectNode } from './Tree';
import { NewProjectDialog } from './dialogs/NewProjectDialog';

export function Sidebar() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const [newProjectOpen, setNewProjectOpen] = useState(false);

  if (!workspace) {
    return (
      <div className="flex h-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
        No workspace loaded.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between px-3 py-2">
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
          {workspace.name}
        </span>
        <button
          type="button"
          aria-label="New project"
          onClick={() => setNewProjectOpen(true)}
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex-1 overflow-auto px-1 pb-2">
        {workspace.projects.length === 0 && (
          <div className="px-3 text-xs text-muted-foreground">No projects yet.</div>
        )}
        {workspace.projects.map((p) => (
          <ProjectNode
            key={p.path}
            path={p.path}
            name={p.name}
            envs={p.environments}
            folders={p.folders}
            requests={p.requests}
          />
        ))}
      </div>
      <NewProjectDialog open={newProjectOpen} onClose={() => setNewProjectOpen(false)} />
    </div>
  );
}
