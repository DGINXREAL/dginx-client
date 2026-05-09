import { useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, Copy, Check, WrapText } from 'lucide-react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import type { Header, RunResult } from '@/shared/types';
import { cn } from '@/renderer/lib/cn';
import { CodeEditor } from './editor/CodeEditor';

type View = 'body' | 'headers';

const colorForStatus = (status: number): string => {
  if (status >= 200 && status < 300) return 'text-emerald-500';
  if (status >= 300 && status < 400) return 'text-sky-500';
  if (status >= 400 && status < 500) return 'text-amber-500';
  if (status >= 500) return 'text-rose-500';
  return 'text-muted-foreground';
};

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const tryPrettyJson = (raw: string): { pretty: string; isJson: boolean } => {
  try {
    return { pretty: JSON.stringify(JSON.parse(raw), null, 2), isJson: true };
  } catch {
    return { pretty: raw, isJson: false };
  }
};

function HeaderList({ headers }: { headers: Header[] }) {
  if (headers.length === 0) return <div className="text-xs text-muted-foreground">No headers.</div>;
  return (
    <div className="space-y-0.5 font-mono text-xs">
      {headers.map((h, i) => (
        <div key={i} className="flex gap-2">
          <span className="shrink-0 font-semibold">{h.name}:</span>
          <span className="break-all">{h.value}</span>
        </div>
      ))}
    </div>
  );
}

function SuccessView({ result }: { result: Extract<RunResult, { ok: true }> }) {
  const [view, setView] = useState<View>('body');
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(true);
  const { pretty, isJson } = tryPrettyJson(result.body);

  const handleCopy = async () => {
    const text = view === 'body' && isJson ? pretty : result.body;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be blocked; fail silently.
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5 text-xs">
        <CheckCircle2 className={`h-3.5 w-3.5 ${colorForStatus(result.status)}`} />
        <span className={`font-mono font-semibold ${colorForStatus(result.status)}`}>
          {result.status} {result.statusText}
        </span>
        <span className="text-muted-foreground">{result.timeMs} ms</span>
        <span className="text-muted-foreground">{formatSize(result.sizeBytes)}</span>
        <button
          type="button"
          onClick={() => setWrap((v) => !v)}
          aria-label="Toggle line wrap"
          title={wrap ? 'Wrap: on' : 'Wrap: off'}
          className={cn(
            'ml-auto inline-flex items-center gap-1 rounded px-2 py-0.5',
            wrap ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          <WrapText className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy response body"
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <div className="flex shrink-0 gap-1 border-b border-border px-3">
        {(['body', 'headers'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={cn(
              'border-b-2 px-3 py-1.5 text-xs',
              view === v ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0">
        {view === 'body' && (
          result.isBinary
            ? <div className="p-3 text-xs text-muted-foreground">Binary response — {formatSize(result.sizeBytes)}.</div>
            : <CodeEditor
                value={isJson ? pretty : result.body}
                language={isJson ? 'json' : 'text'}
                wrap={wrap}
              />
        )}
        {view === 'headers' && (
          <div className="overflow-auto p-3">
            <HeaderList headers={result.headers} />
          </div>
        )}
      </div>
    </div>
  );
}

function ErrorView({ result }: { result: Extract<RunResult, { ok: false }> }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5 text-xs">
        <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
        <span className="font-mono font-semibold text-rose-500">{result.kind}</span>
      </div>
      <div className="flex-1 overflow-auto p-3 font-mono text-xs">
        {result.message}
      </div>
    </div>
  );
}

export function ResponseViewer() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const tab = activePath ? tabs.find((t) => t.path === activePath) ?? null : null;

  if (!tab) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        Open a request to see its response.
      </div>
    );
  }

  if (tab.sending) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Sending…
      </div>
    );
  }

  if (!tab.response) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        No response yet — click Send.
      </div>
    );
  }

  return tab.response.ok
    ? <SuccessView result={tab.response} />
    : <ErrorView result={tab.response} />;
}
