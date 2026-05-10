import { useState } from 'react';
import { Send, ShieldCheck, ShieldOff, BookOpen } from 'lucide-react';
import { Panel, Group as PanelGroup, Separator as PanelResizeHandle } from 'react-resizable-panels';
import { useTabsStore } from '@/renderer/state/tabsStore';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';
import type { Auth, Body, HttpMethod, KeyValue, Request } from '@/shared/types';
import { UrlBar } from './editor/UrlBar';
import { ParamsPanel } from './editor/ParamsPanel';
import { HeadersPanel } from './editor/HeadersPanel';
import { AuthPanel } from './editor/AuthPanel';
import { BodyPanel } from './editor/BodyPanel';
import { GraphqlPanel } from './editor/GraphqlPanel';
import { EnvSelector } from './EnvSelector';
import { SchemaPanel } from './schema/SchemaPanel';
import { useActiveEnvVars } from '@/renderer/lib/useActiveEnvVars';
import { useGraphqlSchema } from '@/renderer/lib/useGraphqlSchema';
import { cn } from '@/renderer/lib/cn';

type Section = 'params' | 'headers' | 'auth' | 'body';

export function RequestEditor() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const update = useTabsStore((s) => s.update);
  const send = useTabsStore((s) => s.send);
  const workspace = useWorkspaceStore((s) => s.workspace);
  const envVars = useActiveEnvVars();
  const [section, setSection] = useState<Section>('params');
  const [showSchema, setShowSchema] = useState(false);

  const tab = activePath ? tabs.find((t) => t.path === activePath) ?? null : null;

  const r: Request = tab?.draft ?? {
    id: '', name: '', type: 'http', url: '',
    params: [], headers: [], auth: { type: 'none' }, body: { type: 'none' },
  };
  const isGraphql = r.type === 'graphql';
  const project = tab && activePath
    ? workspace?.projects.find((p) => activePath.startsWith(p.path + '/')) ?? null
    : null;
  const envName = project?.activeEnvironment ?? null;

  const schemaState = useGraphqlSchema({
    request: r,
    projectPath: project?.path ?? null,
    envName,
    envVars,
    enabled: !!tab && isGraphql && !!r.url.trim(),
  });

  if (!tab) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Click a request in the sidebar to open it.
      </div>
    );
  }

  const setPatch = (patch: Partial<Request>) => update(tab.path, patch);
  const handleSend = () => { void send(tab.path); };

  const sections: Array<{ key: Section; label: string }> = [
    { key: 'params', label: 'Params' },
    { key: 'headers', label: 'Headers' },
    { key: 'auth', label: 'Auth' },
    { key: 'body', label: isGraphql ? 'GraphQL' : 'Body' },
  ];

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="flex gap-2">
        <div className="flex-1">
          <UrlBar
            method={isGraphql ? 'POST' : (r.method ?? 'GET')}
            url={r.url}
            onMethodChange={(m: HttpMethod) => setPatch({ method: m })}
            onUrlChange={(u) => setPatch({ url: u })}
            methodDisabled={isGraphql}
            envVars={envVars}
          />
        </div>
        <EnvSelector />
        {isGraphql && (
          <button
            type="button"
            onClick={() => setShowSchema((v) => !v)}
            aria-label={showSchema ? 'Hide schema' : 'Show schema'}
            title={showSchema ? 'Hide schema' : 'Show schema'}
            className={cn(
              'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-xs',
              showSchema
                ? 'border-foreground bg-accent text-foreground'
                : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <BookOpen className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setPatch({ verifySsl: r.verifySsl === false ? undefined : false })}
          aria-label={r.verifySsl === false ? 'SSL verification disabled' : 'SSL verification enabled'}
          title={r.verifySsl === false ? 'SSL verification: OFF — click to re-enable' : 'SSL verification: ON — click to disable'}
          className={cn(
            'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-xs',
            r.verifySsl === false
              ? 'border-rose-500 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20'
              : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          {r.verifySsl === false ? <ShieldOff className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={handleSend}
          disabled={tab.sending || !r.url.trim()}
          className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {tab.sending ? 'Sending…' : 'Send'}
        </button>
      </div>
      <div className="flex gap-1 border-b border-border">
        {sections.map((s) => (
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
      <div className="flex-1 min-h-0">
        <PanelGroup orientation="horizontal" autoSave="dginx-editor-schema-split">
          <Panel defaultSize="70%" minSize="30%">
            <div className="h-full overflow-auto">
              {section === 'params' && (
                <ParamsPanel value={r.params} onChange={(rows: KeyValue[]) => setPatch({ params: rows })} envVars={envVars} />
              )}
              {section === 'headers' && (
                <HeadersPanel value={r.headers} onChange={(rows: KeyValue[]) => setPatch({ headers: rows })} envVars={envVars} />
              )}
              {section === 'auth' && (
                <AuthPanel value={r.auth} onChange={(a: Auth) => setPatch({ auth: a })} envVars={envVars} />
              )}
              {section === 'body' && !isGraphql && (
                <BodyPanel value={r.body} onChange={(b: Body) => setPatch({ body: b })} envVars={envVars} />
              )}
              {section === 'body' && isGraphql && (
                <GraphqlPanel
                  query={r.graphql?.query ?? ''}
                  variables={r.graphql?.variables ?? ''}
                  onQueryChange={(q) => setPatch({ graphql: { query: q, variables: r.graphql?.variables ?? '' } })}
                  onVariablesChange={(v) => setPatch({ graphql: { query: r.graphql?.query ?? '', variables: v } })}
                  envVars={envVars}
                  schema={schemaState.schema}
                />
              )}
            </div>
          </Panel>
          {isGraphql && showSchema && (
            <>
              <PanelResizeHandle className="w-px bg-border data-[resize-handle-state=hover]:bg-ring" />
              <Panel defaultSize="30%" minSize="15%" maxSize="60%">
                <SchemaPanel
                  status={schemaState.status}
                  introspection={schemaState.introspection}
                  error={schemaState.error}
                  onRefresh={schemaState.refresh}
                  onClose={() => setShowSchema(false)}
                />
              </Panel>
            </>
          )}
        </PanelGroup>
      </div>
    </div>
  );
}
