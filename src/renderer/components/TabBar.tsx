import { X, Circle } from 'lucide-react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import { cn } from '@/renderer/lib/cn';

export function TabBar() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const setActive = useTabsStore((s) => s.setActive);
  const close = useTabsStore((s) => s.close);

  if (tabs.length === 0) return null;

  return (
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
              onClick={(e) => { e.stopPropagation(); close(tab.path); }}
              className="rounded p-0.5 opacity-50 hover:bg-rose-500/20 hover:text-rose-500 hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
