import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('themeStore', () => {
  beforeEach(() => {
    document.documentElement.classList.remove('dark');
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('defaults to system preference (matches dark)', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({
      matches: q === '(prefers-color-scheme: dark)',
      media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
      onchange: null,
    }));
    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().init();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('setTheme(light) removes dark class', async () => {
    document.documentElement.classList.add('dark');
    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(useThemeStore.getState().theme).toBe('light');
  });

  it('setTheme(dark) adds dark class', async () => {
    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('persists theme to localStorage', async () => {
    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('dark');
    expect(localStorage.getItem('dginx-theme')).toBe('dark');
  });
});
