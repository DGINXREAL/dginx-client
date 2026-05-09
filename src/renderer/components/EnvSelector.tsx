import { Globe } from 'lucide-react';
import { useEnvStore } from '@/renderer/state/envStore';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';

export function EnvSelector() {
  const activeName = useEnvStore((s) => s.activeName);
  const setActive = useEnvStore((s) => s.setActive);
  const workspace = useWorkspaceStore((s) => s.workspace);

  // Collect distinct env names across all projects.
  const allNames = new Set<string>();
  workspace?.projects.forEach((p) => p.environments.forEach((e) => allNames.add(e.name)));
  const names = Array.from(allNames).sort();

  return (
    <label className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-2 text-xs">
      <Globe className="h-3.5 w-3.5 text-muted-foreground" />
      <select
        value={activeName ?? ''}
        onChange={(e) => setActive(e.target.value || null)}
        className="bg-transparent outline-none"
      >
        <option value="">No env</option>
        {names.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}
