import { execute } from '@/main/httpExecutor';
import { updateRequest } from '@/main/requestStore';
import { loadEnvVars } from '@/main/environmentStore';
import { resolveRequest } from '@/main/variableResolver';
import type { Request, RunResult } from '@/shared/types';

export const run = async (
  path: string,
  request: Request,
  projectPath: string | null = null,
  envName: string | null = null,
): Promise<RunResult> => {
  const vars = (projectPath && envName)
    ? await loadEnvVars(projectPath, envName)
    : {};
  const r = resolveRequest(request, vars);
  if (!r.ok) {
    const result: RunResult = {
      ok: false,
      kind: 'unresolved-variable',
      message: `Unresolved variable${r.missing.length > 1 ? 's' : ''}: ${r.missing.join(', ')}`,
    };
    await updateRequest(path, { ...request, lastResponse: result });
    return result;
  }
  const result = await execute(r.resolved);
  // Persist the original (unresolved) request so the user keeps their {{var}} references.
  await updateRequest(path, { ...request, lastResponse: result });
  return result;
};
