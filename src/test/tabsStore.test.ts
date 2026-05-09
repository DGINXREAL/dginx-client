import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Request } from '@/shared/types';

const makeRequest = (over: Partial<Request> = {}): Request => ({
  id: 'r-' + Math.random(), name: 'R', type: 'http', method: 'GET', url: '',
  params: [], headers: [],
  auth: { type: 'none' }, body: { type: 'none' },
  ...over,
});

const installApi = (overrides: Partial<{
  read: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
}> = {}) => {
  const read = overrides.read ?? vi.fn().mockImplementation(async (path: string) => ({
    ok: true, request: makeRequest({ id: path, name: 'name-of-' + path }),
  }));
  const update = overrides.update ?? vi.fn().mockResolvedValue({ ok: true, path: 'p' });
  Object.defineProperty(window, 'api', {
    value: {
      ping: vi.fn(),
      workspace: { getSavedPath: vi.fn(), pickAndOpen: vi.fn(), openByPath: vi.fn(), forget: vi.fn() },
      projects: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      folders: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      requests: { create: vi.fn(), rename: vi.fn(), delete: vi.fn(), read, update },
    },
    writable: true, configurable: true,
  });
  return { read, update };
};

describe('tabsStore', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('open() loads a request and sets it active', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/p/login.req.json');
    const s = useTabsStore.getState();
    expect(s.tabs).toHaveLength(1);
    expect(s.tabs[0].path).toBe('/p/login.req.json');
    expect(s.tabs[0].dirty).toBe(false);
    expect(s.activePath).toBe('/p/login.req.json');
  });

  it('open() on an already-open path just focuses it', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    await useTabsStore.getState().open('/b.req.json');
    expect(useTabsStore.getState().activePath).toBe('/b.req.json');
    await useTabsStore.getState().open('/a.req.json');
    expect(useTabsStore.getState().activePath).toBe('/a.req.json');
    expect(useTabsStore.getState().tabs).toHaveLength(2);
  });

  it('update() marks the tab dirty and patches draft', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'https://e.com' });
    const tab = useTabsStore.getState().tabs[0];
    expect(tab.dirty).toBe(true);
    expect(tab.draft.url).toBe('https://e.com');
  });

  it('save() persists draft and clears dirty', async () => {
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    installApi({ update });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'https://e.com' });
    await useTabsStore.getState().save('/a.req.json');
    expect(update).toHaveBeenCalled();
    const tab = useTabsStore.getState().tabs[0];
    expect(tab.dirty).toBe(false);
    expect(tab.saved.url).toBe('https://e.com');
  });

  it('save() on a clean tab is a no-op (no IPC call)', async () => {
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    installApi({ update });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    await useTabsStore.getState().save('/a.req.json');
    expect(update).not.toHaveBeenCalled();
  });

  it('debounced save fires after the timeout', async () => {
    vi.useFakeTimers();
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    installApi({ update });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'https://e.com' });
    expect(update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('rapid updates coalesce into one save', async () => {
    vi.useFakeTimers();
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    installApi({ update });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'a' });
    await vi.advanceTimersByTimeAsync(200);
    useTabsStore.getState().update('/a.req.json', { url: 'ab' });
    await vi.advanceTimersByTimeAsync(200);
    useTabsStore.getState().update('/a.req.json', { url: 'abc' });
    await vi.advanceTimersByTimeAsync(600);
    expect(update).toHaveBeenCalledTimes(1);
    expect((update.mock.calls[0][1] as Request).url).toBe('abc');
  });

  it('close() removes the tab and picks a neighbor as active', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    await useTabsStore.getState().open('/b.req.json');
    await useTabsStore.getState().open('/c.req.json');
    useTabsStore.getState().close('/b.req.json');
    expect(useTabsStore.getState().tabs.map((t) => t.path)).toEqual(['/a.req.json', '/c.req.json']);
    expect(useTabsStore.getState().activePath).toBe('/c.req.json');
  });

  it('close() the only tab clears activePath', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().close('/a.req.json');
    expect(useTabsStore.getState().tabs).toHaveLength(0);
    expect(useTabsStore.getState().activePath).toBeNull();
  });

  it('setActive() switches the active tab', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    await useTabsStore.getState().open('/b.req.json');
    useTabsStore.getState().setActive('/a.req.json');
    expect(useTabsStore.getState().activePath).toBe('/a.req.json');
  });

  it('open() that fails to read returns and surfaces the error', async () => {
    installApi({
      read: vi.fn().mockResolvedValue({ ok: false, kind: 'not-found', message: 'gone' }),
    });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    const result = await useTabsStore.getState().open('/missing.req.json');
    expect(result.ok).toBe(false);
    expect(useTabsStore.getState().tabs).toHaveLength(0);
  });
});
