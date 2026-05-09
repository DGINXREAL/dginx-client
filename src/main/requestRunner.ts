import { execute } from '@/main/httpExecutor';
import { updateRequest } from '@/main/requestStore';
import { loadEnvVars } from '@/main/environmentStore';
import { resolveRequest } from '@/main/variableResolver';
import type { Request, RunResult } from '@/shared/types';

const buildGraphqlBody = (req: Request): { ok: true; json: string } | { ok: false; message: string } => {
  const query = req.graphql?.query ?? '';
  const rawVariables = req.graphql?.variables?.trim() ?? '';
  let variables: unknown = {};
  if (rawVariables !== '') {
    try {
      variables = JSON.parse(rawVariables);
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `Invalid GraphQL variables JSON: ${m}` };
    }
  }
  return { ok: true, json: JSON.stringify({ query, variables }) };
};

const transformGraphqlToHttp = (req: Request, body: string): Request => ({
  ...req,
  method: 'POST',
  body: { type: 'json', content: body },
});

export const run = async (
  path: string,
  request: Request,
  projectPath: string | null,
  envName: string | null,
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

  let toExecute = r.resolved;
  if (toExecute.type === 'graphql') {
    const built = buildGraphqlBody(toExecute);
    if (!built.ok) {
      const result: RunResult = { ok: false, kind: 'invalid-variables-json', message: built.message };
      await updateRequest(path, { ...request, lastResponse: result });
      return result;
    }
    toExecute = transformGraphqlToHttp(toExecute, built.json);
  }

  const result = await execute(toExecute);
  await updateRequest(path, { ...request, lastResponse: result });
  return result;
};
