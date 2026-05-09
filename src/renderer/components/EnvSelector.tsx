import { Globe } from 'lucide-react';
import { api } from '@/renderer/lib/api';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';
import { useTabsStore } from '@/renderer/state/tabsStore';

export function EnvSelector() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const refresh = useWorkspaceStore((s) => s.refresh);
  const activePath = useTabsStore((s) => s.activePath);

  const project = activePath
    ? workspace?.projects.find((p) => activePath.startsWith(p.path + '/'))
    : null;

  const names = project ? project.environments.map((e) => e.name).sort() : [];
  const activeName = project?.activeEnvironment ?? '';
  const disabled = !project;

  const handleChange = async (next: string) => {
    if (!project) return;
    await api.projects.setActiveEnvironment(project.path, next === '' ? null : next);
    await refresh();
  };

  return (
    <label
      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-2 text-xs"
      title={project ? `Environment for ${project.name}` : 'Open a request to pick an environment'}
    >
      <Globe className="h-3.5 w-3.5 text-muted-foreground" />
      <select
        value={names.includes(activeName) ? activeName : ''}
        onChange={(e) => void handleChange(e.target.value)}
        disabled={disabled}
        className="bg-transparent outline-none disabled:opacity-50"
      >
        <option value="">No env</option>
        {names.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}
