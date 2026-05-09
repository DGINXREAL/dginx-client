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
    onChange: vi.fn(() => () => undefined),
    ...overrides,
  };
  Object.defineProperty(window, 'api', {
    value: {
      ping: vi.fn(),
      workspace: ws,
      projects: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      folders:  { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      requests: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
    },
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

  it('createProject calls api.projects.create with workspace path and refreshes', async () => {
    const initialWs: Workspace = { path: '/ws', name: 'WS', projects: [] };
    const refreshedWs: Workspace = {
      path: '/ws',
      name: 'WS',
      projects: [{
        path: '/ws/new', name: 'New', folders: [], requests: [], environments: [],
      }],
    };
    const create = vi.fn().mockResolvedValue({ ok: true, path: '/ws/new' });
    const openByPath = vi.fn()
      .mockResolvedValueOnce({ ok: true, workspace: initialWs })
      .mockResolvedValueOnce({ ok: true, workspace: refreshedWs });
    Object.defineProperty(window, 'api', {
      value: {
        ping: vi.fn(),
        workspace: {
          getSavedPath: vi.fn().mockResolvedValue('/ws'),
          pickAndOpen: vi.fn(),
          openByPath,
          forget: vi.fn(),
          onChange: vi.fn(() => () => undefined),
        },
        projects: { create, rename: vi.fn(), delete: vi.fn() },
        folders:  { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        requests: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      },
      writable: true,
      configurable: true,
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const r = await useWorkspaceStore.getState().createProject('New');
    expect(r.ok).toBe(true);
    expect(create).toHaveBeenCalledWith('/ws', 'New');
    expect(openByPath).toHaveBeenCalledTimes(2); // init + refresh
    expect(useWorkspaceStore.getState().workspace?.projects).toHaveLength(1);
  });

  it('createProject without loaded workspace returns fs error', async () => {
    Object.defineProperty(window, 'api', {
      value: {
        ping: vi.fn(),
        workspace: { getSavedPath: vi.fn().mockResolvedValue(null), pickAndOpen: vi.fn(), openByPath: vi.fn(), forget: vi.fn(), onChange: vi.fn(() => () => undefined) },
        projects: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        folders:  { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        requests: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      },
      writable: true,
      configurable: true,
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const r = await useWorkspaceStore.getState().createProject('X');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('fs');
  });

  it('failed mutations do not refresh the workspace', async () => {
    const initialWs: Workspace = { path: '/ws', name: 'WS', projects: [] };
    const create = vi.fn().mockResolvedValue({ ok: false, kind: 'exists', message: 'already there' });
    const openByPath = vi.fn().mockResolvedValue({ ok: true, workspace: initialWs });
    Object.defineProperty(window, 'api', {
      value: {
        ping: vi.fn(),
        workspace: {
          getSavedPath: vi.fn().mockResolvedValue('/ws'),
          pickAndOpen: vi.fn(),
          openByPath,
          forget: vi.fn(),
          onChange: vi.fn(() => () => undefined),
        },
        projects: { create, rename: vi.fn(), delete: vi.fn() },
        folders:  { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        requests: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      },
      writable: true,
      configurable: true,
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const r = await useWorkspaceStore.getState().createProject('X');
    expect(r.ok).toBe(false);
    // init called openByPath once; no second call from refresh
    expect(openByPath).toHaveBeenCalledTimes(1);
  });
});
