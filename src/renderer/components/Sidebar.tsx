import { useWorkspaceStore } from '@/renderer/state/workspaceStore';
import { ProjectNode } from './Tree';

export function Sidebar() {
  const workspace = useWorkspaceStore((s) => s.workspace);

  if (!workspace) {
    return (
      <div className="flex h-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
        No workspace loaded.
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto p-2">
      <div className="mb-2 px-2 text-[10px] uppercase tracking-wide text-muted-foreground">
        {workspace.name}
      </div>
      {workspace.projects.length === 0 && (
        <div className="px-2 text-xs text-muted-foreground">No projects yet.</div>
      )}
      {workspace.projects.map((p) => (
        <ProjectNode
          key={p.path}
          name={p.name}
          envs={p.environments}
          folders={p.folders}
          requests={p.requests}
        />
      ))}
    </div>
  );
}
