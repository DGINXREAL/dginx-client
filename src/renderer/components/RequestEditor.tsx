import { useState } from 'react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import type { Auth, Body, HttpMethod, KeyValue, Request } from '@/shared/types';
import { UrlBar } from './editor/UrlBar';
import { ParamsPanel } from './editor/ParamsPanel';
import { HeadersPanel } from './editor/HeadersPanel';
import { AuthPanel } from './editor/AuthPanel';
import { BodyPanel } from './editor/BodyPanel';
import { cn } from '@/renderer/lib/cn';

type Section = 'params' | 'headers' | 'auth' | 'body';

const SECTIONS: Array<{ key: Section; label: string }> = [
  { key: 'params', label: 'Params' },
  { key: 'headers', label: 'Headers' },
  { key: 'auth', label: 'Auth' },
  { key: 'body', label: 'Body' },
];

export function RequestEditor() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const update = useTabsStore((s) => s.update);
  const [section, setSection] = useState<Section>('params');

  const tab = activePath ? tabs.find((t) => t.path === activePath) ?? null : null;

  if (!tab) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Click a request in the sidebar to open it.
      </div>
    );
  }

  const r = tab.draft;
  const setPatch = (patch: Partial<Request>) => update(tab.path, patch);

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <UrlBar
        method={r.method ?? 'GET'}
        url={r.url}
        onMethodChange={(m: HttpMethod) => setPatch({ method: m })}
        onUrlChange={(u) => setPatch({ url: u })}
      />
      <div className="flex gap-1 border-b border-border">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSection(s.key)}
            className={cn(
              'border-b-2 px-3 py-1.5 text-xs',
              section === s.key
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-auto">
        {section === 'params' && (
          <ParamsPanel value={r.params} onChange={(rows: KeyValue[]) => setPatch({ params: rows })} />
        )}
        {section === 'headers' && (
          <HeadersPanel value={r.headers} onChange={(rows: KeyValue[]) => setPatch({ headers: rows })} />
        )}
        {section === 'auth' && (
          <AuthPanel value={r.auth} onChange={(a: Auth) => setPatch({ auth: a })} />
        )}
        {section === 'body' && (
          <BodyPanel value={r.body} onChange={(b: Body) => setPatch({ body: b })} />
        )}
      </div>
    </div>
  );
}
