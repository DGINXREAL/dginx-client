import { useState } from 'react';
import { ChevronDown, ChevronRight, Folder as FolderIcon, Globe } from 'lucide-react';
import type { Folder, RequestRef } from '@/shared/types';

const methodColor: Record<string, string> = {
  GET: 'text-emerald-500',
  POST: 'text-amber-500',
  PUT: 'text-sky-500',
  PATCH: 'text-violet-500',
  DELETE: 'text-rose-500',
  HEAD: 'text-muted-foreground',
  OPTIONS: 'text-muted-foreground',
};

export function RequestNode({ req }: { req: RequestRef }) {
  const label = req.type === 'graphql' ? 'GQL' : (req.method ?? '?');
  const color = req.type === 'graphql' ? 'text-fuchsia-500' : methodColor[label] ?? 'text-muted-foreground';
  return (
    <div className="flex items-center gap-2 rounded px-2 py-1 hover:bg-accent">
      <span className={`w-12 shrink-0 font-mono text-[10px] font-semibold uppercase ${color}`}>{label}</span>
      <span className="truncate text-sm">{req.name}</span>
    </div>
  );
}

export function FolderNode({ folder, depth }: { folder: Folder; depth: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm hover:bg-accent"
        style={{ paddingLeft: depth * 12 + 8 }}
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <FolderIcon className="h-3 w-3 text-muted-foreground" />
        <span className="truncate">{folder.name}</span>
      </button>
      {open && (
        <div>
          {folder.folders.map((f) => <FolderNode key={f.path} folder={f} depth={depth + 1} />)}
          {folder.requests.map((r) => (
            <div key={r.path} style={{ paddingLeft: (depth + 1) * 12 + 8 }}>
              <RequestNode req={r} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProjectNode({
  name,
  envs,
  folders,
  requests,
}: {
  name: string;
  envs: { name: string }[];
  folders: Folder[];
  requests: RequestRef[];
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm font-semibold hover:bg-accent"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span className="truncate">{name}</span>
      </button>
      {open && (
        <div>
          {envs.length > 0 && (
            <div className="mt-1 flex items-center gap-1 px-3 text-[10px] uppercase tracking-wide text-muted-foreground">
              <Globe className="h-3 w-3" />
              <span>{envs.map((e) => e.name).join(' · ')}</span>
            </div>
          )}
          {folders.map((f) => <FolderNode key={f.path} folder={f} depth={1} />)}
          {requests.map((r) => (
            <div key={r.path} style={{ paddingLeft: 1 * 12 + 8 }}>
              <RequestNode req={r} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
