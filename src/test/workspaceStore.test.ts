import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Workspace, OpenWorkspaceResult } from '@/shared/types';

const makeWorkspace = (): Workspace => ({
  path: '/x',
  name: 'X',
  projects: [],
});

const installApiMock = (overrides: Partial<Window['api']['workspace']> = {}) => {
  const ws = {
    getSavedPath: vi.fn().mockResolvedValue(null),
    pickAndOpen: vi.fn().mockResolvedValue({ ok: false, kind: 'cancelled', message: '' } as OpenWorkspaceResult),
    openByPath: vi.fn().mockResolvedValue({ ok: false, kind: 'cancelled', message: '' } as OpenWorkspaceResult),
    forget: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  Object.defineProperty(window, 'api', {
    value: { ping: vi.fn(), workspace: ws },
    writable: true,
    configurable: true,
  });
  return ws;
};

describe('workspaceStore', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('init() with no saved path leaves status idle', async () => {
    installApiMock();
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const s = useWorkspaceStore.getState();
    expect(s.status).toBe('idle');
    expect(s.workspace).toBeNull();
  });

  it('init() with saved path opens the workspace', async () => {
    installApiMock({
      getSavedPath: vi.fn().mockResolvedValue('/saved'),
      openByPath: vi.fn().mockResolvedValue({ ok: true, workspace: makeWorkspace() }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const s = useWorkspaceStore.getState();
    expect(s.status).toBe('loaded');
    expect(s.workspace?.name).toBe('X');
  });

  it('init() with saved path that fails to open surfaces error', async () => {
    installApiMock({
      getSavedPath: vi.fn().mockResolvedValue('/missing'),
      openByPath: vi.fn().mockResolvedValue({ ok: false, kind: 'not-found', message: 'gone' }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const s = useWorkspaceStore.getState();
    expect(s.status).toBe('error');
    expect(s.error?.kind).toBe('not-found');
    expect(s.workspace).toBeNull();
  });

  it('pickAndOpen() success transitions to loaded', async () => {
    installApiMock({
      pickAndOpen: vi.fn().mockResolvedValue({ ok: true, workspace: makeWorkspace() }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().pickAndOpen();
    expect(useWorkspaceStore.getState().status).toBe('loaded');
  });

  it('pickAndOpen() cancellation leaves prior state unchanged', async () => {
    installApiMock({
      pickAndOpen: vi.fn().mockResolvedValue({ ok: false, kind: 'cancelled', message: '' }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().pickAndOpen();
    expect(useWorkspaceStore.getState().status).toBe('idle');
    expect(useWorkspaceStore.getState().error).toBeNull();
  });

  it('pickAndOpen() non-cancel error sets error state', async () => {
    installApiMock({
      pickAndOpen: vi.fn().mockResolvedValue({ ok: false, kind: 'not-empty', message: 'has files' }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().pickAndOpen();
    const s = useWorkspaceStore.getState();
    expect(s.status).toBe('error');
    expect(s.error?.kind).toBe('not-empty');
  });

  it('forget() resets to idle and calls api.forget', async () => {
    const forget = vi.fn().mockResolvedValue(undefined);
    installApiMock({
      pickAndOpen: vi.fn().mockResolvedValue({ ok: true, workspace: makeWorkspace() }),
      forget,
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().pickAndOpen();
    await useWorkspaceStore.getState().forget();
    expect(forget).toHaveBeenCalledTimes(1);
    expect(useWorkspaceStore.getState().status).toBe('idle');
    expect(useWorkspaceStore.getState().workspace).toBeNull();
  });
});
