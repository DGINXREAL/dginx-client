import chokidar, { type FSWatcher } from 'chokidar';

let current: FSWatcher | null = null;

export type ChangeKind = 'add' | 'addDir' | 'change' | 'unlink' | 'unlinkDir';

export const startWatcher = async (
  workspacePath: string,
  onChange: (kind: ChangeKind, path: string) => void,
): Promise<void> => {
  if (current) await current.close();
  current = chokidar.watch(workspacePath, {
    ignoreInitial: true,
    ignored: ['**/.git/**', '**/.DS_Store', '**/node_modules/**'],
  });
  current.on('add', (p) => onChange('add', p));
  current.on('addDir', (p) => onChange('addDir', p));
  current.on('change', (p) => onChange('change', p));
  current.on('unlink', (p) => onChange('unlink', p));
  current.on('unlinkDir', (p) => onChange('unlinkDir', p));
  await new Promise<void>((resolve) => {
    if (!current) { resolve(); return; }
    current.once('ready', () => resolve());
  });
};

export const stopWatcher = async (): Promise<void> => {
  if (!current) return;
  await current.close();
  current = null;
};
