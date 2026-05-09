import { useState } from 'react';
import { X, Circle } from 'lucide-react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import { cn } from '@/renderer/lib/cn';
import { Dialog } from './ui/Dialog';

interface CloseRequest { path: string; name: string }

export function TabBar() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const setActive = useTabsStore((s) => s.setActive);
  const close = useTabsStore((s) => s.close);
  const save = useTabsStore((s) => s.save);

  const [pendingClose, setPendingClose] = useState<CloseRequest | null>(null);

  if (tabs.length === 0) return null;

  const requestClose = (path: string, name: string) => {
    const tab = tabs.find((t) => t.path === path);
    if (!tab || !tab.dirty) {
      close(path);
      return;
    }
    setPendingClose({ path, name });
  };

  const closeNow = () => {
    if (pendingClose) close(pendingClose.path);
    setPendingClose(null);
  };

  const saveAndClose = async () => {
    if (!pendingClose) return;
    await save(pendingClose.path);
    close(pendingClose.path);
    setPendingClose(null);
  };

  return (
    <>
      <div className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-border">
        {tabs.map((tab) => {
          const active = tab.path === activePath;
          return (
            <div
              key={tab.path}
              className={cn(
                'group flex shrink-0 cursor-pointer items-center gap-2 border-r border-border px-3 text-xs',
                active ? 'bg-background' : 'bg-muted hover:bg-accent',
              )}
              onClick={() => setActive(tab.path)}
            >
              <span className="max-w-[14rem] truncate">{tab.draft.name || 'Untitled'}</span>
              {tab.dirty && <Circle className="h-2 w-2 fill-current text-amber-500" />}
              <button
                type="button"
                aria-label={`Close ${tab.draft.name || 'tab'}`}
                onClick={(e) => { e.stopPropagation(); requestClose(tab.path, tab.draft.name); }}
                className="rounded p-0.5 opacity-50 hover:bg-rose-500/20 hover:text-rose-500 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
      <Dialog
        open={pendingClose !== null}
        onClose={() => setPendingClose(null)}
        title="Unsaved changes"
      >
        <p className="text-sm">
          The request <span className="font-mono">{pendingClose?.name}</span> has unsaved changes.
          Save before closing?
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setPendingClose(null)}
            className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={closeNow}
            className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={() => void saveAndClose()}
            className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Save
          </button>
        </div>
      </Dialog>
    </>
  );
}
