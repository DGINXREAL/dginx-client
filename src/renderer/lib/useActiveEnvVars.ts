import { useEffect, useState } from 'react';
import { api } from '@/renderer/lib/api';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';
import { useTabsStore } from '@/renderer/state/tabsStore';

/**
 * Returns the resolved variables map of the active project's active
 * environment. Empty object when no project / no active env.
 *
 * Re-fetches when the env path changes (e.g. user picks a different
 * env, or switches to a tab in another project). Lightweight — env
 * files are tiny.
 */
export function useActiveEnvVars(): Record<string, string> {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const activePath = useTabsStore((s) => s.activePath);

  const project = activePath
    ? workspace?.projects.find((p) => activePath.startsWith(p.path + '/'))
    : undefined;
  const envName = project?.activeEnvironment;
  const envPath = project?.environments.find((e) => e.name === envName)?.path;

  const [vars, setVars] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!envPath) { setVars({}); return; }
    let cancelled = false;
    void api.environments.read(envPath).then((r) => {
      if (cancelled) return;
      setVars(r.ok ? r.environment.variables : {});
    });
    return () => { cancelled = true; };
  }, [envPath]);

  return vars;
}
