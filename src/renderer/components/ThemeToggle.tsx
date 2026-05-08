import type { ReactNode } from 'react';
import { Moon, Sun, Monitor } from 'lucide-react';
import { useThemeStore, type Theme } from '@/renderer/state/themeStore';

const icons: Record<Theme, ReactNode> = {
  light: <Sun className="h-4 w-4" />,
  dark: <Moon className="h-4 w-4" />,
  system: <Monitor className="h-4 w-4" />,
};

const order: Theme[] = ['light', 'dark', 'system'];

export function ThemeToggle() {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const next = order[(order.indexOf(theme) + 1) % order.length];
  return (
    <button
      type="button"
      aria-label={`theme: ${theme} (click for ${next})`}
      onClick={() => setTheme(next)}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-accent"
    >
      {icons[theme]}
    </button>
  );
}
