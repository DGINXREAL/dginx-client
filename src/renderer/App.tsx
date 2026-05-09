import { useEffect } from 'react';
import { useThemeStore } from './state/themeStore';
import { useWorkspaceStore } from './state/workspaceStore';
import { AppShell } from './components/AppShell';
import { WorkspacePicker } from './components/WorkspacePicker';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useGlobalKeybindings } from './lib/useGlobalKeybindings';

export function App() {
  const initTheme = useThemeStore((s) => s.init);
  const initWorkspace = useWorkspaceStore((s) => s.init);
  const status = useWorkspaceStore((s) => s.status);

  useEffect(() => initTheme(), [initTheme]);
  useEffect(() => { void initWorkspace(); }, [initWorkspace]);
  useGlobalKeybindings();

  return (
    <ErrorBoundary>
      {(status === 'idle' || status === 'error') && <WorkspacePicker />}
      {status === 'loading' && (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          Loading workspace…
        </div>
      )}
      {status === 'loaded' && <AppShell />}
    </ErrorBoundary>
  );
}
