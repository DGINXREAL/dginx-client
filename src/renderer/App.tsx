import { useEffect } from 'react';
import { useThemeStore } from './state/themeStore';
import { AppShell } from './components/AppShell';

export function App() {
  const init = useThemeStore((s) => s.init);
  useEffect(() => {
    return init();
  }, [init]);
  return <AppShell />;
}
