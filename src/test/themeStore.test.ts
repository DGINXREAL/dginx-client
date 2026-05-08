import { describe, it, expect, beforeEach, vi } from 'vitest';

interface MatchMediaMock {
  matches: boolean;
  media: string;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  addListener: ReturnType<typeof vi.fn>;
  removeListener: ReturnType<typeof vi.fn>;
  dispatchEvent: ReturnType<typeof vi.fn>;
  onchange: null;
}

const makeMatchMedia = (matches: boolean) => {
  const listeners: ((e: MediaQueryListEvent) => void)[] = [];
  const mock: MatchMediaMock = {
    matches,
    media: '(prefers-color-scheme: dark)',
    addEventListener: vi.fn((_event: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners.push(cb);
    }),
    removeEventListener: vi.fn((_event: string, cb: (e: MediaQueryListEvent) => void) => {
      const i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    }),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
  };
  return { mock, listeners };
};

describe('themeStore', () => {
  beforeEach(() => {
    vi.resetModules();
    document.documentElement.classList.remove('dark');
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('defaults to system preference (matches dark)', async () => {
    const { mock } = makeMatchMedia(true);
    vi.spyOn(window, 'matchMedia').mockReturnValue(mock as unknown as MediaQueryList);

    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().init();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('setTheme(light) removes dark class', async () => {
    const { mock } = makeMatchMedia(false);
    vi.spyOn(window, 'matchMedia').mockReturnValue(mock as unknown as MediaQueryList);
    document.documentElement.classList.add('dark');

    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(useThemeStore.getState().theme).toBe('light');
  });

  it('setTheme(dark) adds dark class', async () => {
    const { mock } = makeMatchMedia(false);
    vi.spyOn(window, 'matchMedia').mockReturnValue(mock as unknown as MediaQueryList);

    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('persists theme to localStorage', async () => {
    const { mock } = makeMatchMedia(false);
    vi.spyOn(window, 'matchMedia').mockReturnValue(mock as unknown as MediaQueryList);

    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('dark');
    expect(localStorage.getItem('dginx-theme')).toBe('dark');
  });

  it('init() returns a cleanup that removes the system listener', async () => {
    const { mock } = makeMatchMedia(false);
    vi.spyOn(window, 'matchMedia').mockReturnValue(mock as unknown as MediaQueryList);

    const { useThemeStore } = await import('@/renderer/state/themeStore');
    const cleanup = useThemeStore.getState().init();
    expect(mock.addEventListener).toHaveBeenCalledTimes(1);
    cleanup();
    expect(mock.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it('setTheme(system) registers the OS listener and reacts to changes', async () => {
    const { mock, listeners } = makeMatchMedia(false);
    vi.spyOn(window, 'matchMedia').mockReturnValue(mock as unknown as MediaQueryList);

    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    useThemeStore.getState().setTheme('system');
    expect(mock.addEventListener).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Simulate OS flipping to dark
    mock.matches = true;
    listeners.forEach((cb) => cb({} as MediaQueryListEvent));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('setTheme(light) after system removes the OS listener', async () => {
    const { mock } = makeMatchMedia(false);
    vi.spyOn(window, 'matchMedia').mockReturnValue(mock as unknown as MediaQueryList);

    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('system');
    expect(mock.addEventListener).toHaveBeenCalledTimes(1);

    useThemeStore.getState().setTheme('light');
    expect(mock.removeEventListener).toHaveBeenCalledTimes(1);
  });
});
