// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('workspaceWatcher', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dginx-watch-'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it('emits changes when a file is added under the watched path', async () => {
    const { startWatcher, stopWatcher } = await import('@/main/workspaceWatcher');
    const handler = vi.fn();
    await startWatcher(dir, handler);

    await sleep(120);
    writeFileSync(join(dir, 'new-file.txt'), 'hi');
    await sleep(300);

    expect(handler).toHaveBeenCalled();
    await stopWatcher();
  });

  it('stopWatcher() prevents further events', async () => {
    const { startWatcher, stopWatcher } = await import('@/main/workspaceWatcher');
    const handler = vi.fn();
    await startWatcher(dir, handler);
    await sleep(120);

    await stopWatcher();
    handler.mockClear();
    writeFileSync(join(dir, 'x.txt'), 'hi');
    await sleep(300);
    expect(handler).not.toHaveBeenCalled();
  });

  it('startWatcher replaces a previously-running watcher', async () => {
    const { startWatcher, stopWatcher } = await import('@/main/workspaceWatcher');
    const handlerA = vi.fn();
    const handlerB = vi.fn();
    await startWatcher(dir, handlerA);
    await sleep(120);

    await startWatcher(dir, handlerB);
    await sleep(120);
    handlerA.mockClear();
    handlerB.mockClear();

    writeFileSync(join(dir, 'x.txt'), 'hi');
    await sleep(300);
    expect(handlerB).toHaveBeenCalled();
    expect(handlerA).not.toHaveBeenCalled();
    await stopWatcher();
  });
});
