import { execute } from '@/main/httpExecutor';
import { updateRequest } from '@/main/requestStore';
import type { Request, RunResult } from '@/shared/types';

export const run = async (path: string, request: Request): Promise<RunResult> => {
  const result = await execute(request);
  await updateRequest(path, { ...request, lastResponse: result });
  return result;
};
