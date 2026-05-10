import { useState, useRef, useEffect, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Folder as FolderIcon, Globe, MoreHorizontal, Plus, FolderPlus, FileText, Pencil, Trash2 } from 'lucide-react';
import type { Folder, RequestRef, EnvironmentRef } from '@/shared/types';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';
import { useTabsStore } from '@/renderer/state/tabsStore';
import { useTreeExpansionStore } from '@/renderer/state/treeExpansionStore';
import { DropdownMenu, DropdownMenuItem } from './ui/DropdownMenu';
import { NewFolderDialog } from './dialogs/NewFolderDialog';
import { NewRequestDialog } from './dialogs/NewRequestDialog';
import { ConfirmDeleteDialog } from './dialogs/ConfirmDeleteDialog';
import { NewEnvironmentDialog } from './dialogs/NewEnvironmentDialog';
import { EditEnvironmentDialog } from './dialogs/EditEnvironmentDialog';

const methodColor: Record<string, string> = {
  GET: 'text-emerald-500',
  POST: 'text-amber-500',
  PUT: 'text-sky-500',
  PATCH: 'text-violet-500',
  DELETE: 'text-rose-500',
  HEAD: 'text-muted-foreground',
  OPTIONS: 'text-muted-foreground',
};

function InlineNameEditor({ initial, onSubmit, onCancel }: { initial: string; onSubmit: (v: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  return (
    <input
      ref={inputRef}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onBlur={() => onSubmit(value.trim() || initial)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); onSubmit(value.trim() || initial); }
        if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
      }}
      className="h-5 w-full rounded border border-border bg-background px-1 text-sm"
    />
  );
}

function HoverActions({ children }: { children: ReactNode }) {
  return (
    <span className="ml-auto flex items-center gap-0.5 opacity-0 group-hover:opacity-100">
      {children}
    </span>
  );
}

function IconBtn({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      {children}
    </button>
  );
}

export function RequestNode({ req }: { req: RequestRef }) {
  const renameRequest = useWorkspaceStore((s) => s.renameRequest);
  const deleteRequest = useWorkspaceStore((s) => s.deleteRequest);
  const openTab = useTabsStore((s) => s.open);
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  const label = req.type === 'graphql' ? 'GQL' : (req.method ?? '?');
  const color = req.type === 'graphql' ? 'text-fuchsia-500' : methodColor[label] ?? 'text-muted-foreground';

  return (
    <>
      <div className="group flex items-center gap-2 rounded px-2 py-1 hover:bg-accent">
        <button
          type="button"
          onClick={() => { if (!editing) void openTab(req.path); }}
          className="flex flex-1 items-center gap-2 text-left"
        >
          <span className={`w-12 shrink-0 font-mono text-[10px] font-semibold uppercase ${color}`}>{label}</span>
          {editing ? (
            <InlineNameEditor
              initial={req.name}
              onSubmit={async (v) => { setEditing(false); if (v !== req.name) await renameRequest(req.path, v); }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <span className="truncate text-sm">{req.name}</span>
          )}
        </button>
        {!editing && (
          <HoverActions>
            <DropdownMenu trigger={<IconBtn onClick={() => undefined} label="Request actions"><MoreHorizontal className="h-3.5 w-3.5" /></IconBtn>}>
              <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" /> Rename</DropdownMenuItem>
              <DropdownMenuItem destructive onSelect={() => setConfirmDel(true)}><Trash2 className="h-3.5 w-3.5" /> Delete</DropdownMenuItem>
            </DropdownMenu>
          </HoverActions>
        )}
      </div>
      <ConfirmDeleteDialog
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        entity="request"
        name={req.name}
        onConfirm={() => deleteRequest(req.path)}
      />
    </>
  );
}

export function FolderNode({ folder, depth }: { folder: Folder; depth: number }) {
  const renameFolder = useWorkspaceStore((s) => s.renameFolder);
  const deleteFolder = useWorkspaceStore((s) => s.deleteFolder);
  const open = useTreeExpansionStore((s) => s.expanded[folder.path] ?? false);
  const setExpanded = useTreeExpansionStore((s) => s.setExpanded);
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(open) : next;
    setExpanded(folder.path, value);
  };
  const [editing, setEditing] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newRequestOpen, setNewRequestOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  return (
    <div>
      <div
        className="group flex items-center gap-1 rounded px-2 py-1 text-sm hover:bg-accent"
        style={{ paddingLeft: depth * 12 + 8 }}
      >
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex flex-1 items-center gap-1 text-left">
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          <FolderIcon className="h-3 w-3 text-muted-foreground" />
          {editing ? (
            <InlineNameEditor
              initial={folder.name}
              onSubmit={async (v) => { setEditing(false); if (v !== folder.name) await renameFolder(folder.path, v); }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <span className="truncate">{folder.name}</span>
          )}
        </button>
        {!editing && (
          <HoverActions>
            <DropdownMenu trigger={<IconBtn onClick={() => undefined} label="Add to folder"><Plus className="h-3.5 w-3.5" /></IconBtn>}>
              <DropdownMenuItem onSelect={() => setNewFolderOpen(true)}><FolderPlus className="h-3.5 w-3.5" /> New folder</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setNewRequestOpen(true)}><FileText className="h-3.5 w-3.5" /> New request</DropdownMenuItem>
            </DropdownMenu>
            <DropdownMenu trigger={<IconBtn onClick={() => undefined} label="Folder actions"><MoreHorizontal className="h-3.5 w-3.5" /></IconBtn>}>
              <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" /> Rename</DropdownMenuItem>
              <DropdownMenuItem destructive onSelect={() => setConfirmDel(true)}><Trash2 className="h-3.5 w-3.5" /> Delete</DropdownMenuItem>
            </DropdownMenu>
          </HoverActions>
        )}
      </div>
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
      <NewFolderDialog open={newFolderOpen} onClose={() => setNewFolderOpen(false)} parentPath={folder.path} />
      <NewRequestDialog open={newRequestOpen} onClose={() => setNewRequestOpen(false)} parentPath={folder.path} />
      <ConfirmDeleteDialog
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        entity="folder"
        name={folder.name}
        onConfirm={() => deleteFolder(folder.path)}
      />
    </div>
  );
}

export function ProjectNode({
  path,
  name,
  envs,
  folders,
  requests,
}: {
  path: string;
  name: string;
  envs: EnvironmentRef[];
  folders: Folder[];
  requests: RequestRef[];
}) {
  const renameProject = useWorkspaceStore((s) => s.renameProject);
  const deleteProject = useWorkspaceStore((s) => s.deleteProject);
  const openStored = useTreeExpansionStore((s) => s.expanded[path]);
  const setExpanded = useTreeExpansionStore((s) => s.setExpanded);
  const open = openStored ?? true;
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(open) : next;
    setExpanded(path, value);
  };
  const [editing, setEditing] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newRequestOpen, setNewRequestOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [newEnvOpen, setNewEnvOpen] = useState(false);
  const [editingEnvPath, setEditingEnvPath] = useState<string | null>(null);

  return (
    <div className="mb-2">
      <div className="group flex items-center gap-1 rounded px-2 py-1 text-sm font-semibold hover:bg-accent">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex flex-1 items-center gap-1 text-left">
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          {editing ? (
            <InlineNameEditor
              initial={name}
              onSubmit={async (v) => { setEditing(false); if (v !== name) await renameProject(path, v); }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <span className="truncate">{name}</span>
          )}
        </button>
        {!editing && (
          <HoverActions>
            <DropdownMenu trigger={<IconBtn onClick={() => undefined} label="Add to project"><Plus className="h-3.5 w-3.5" /></IconBtn>}>
              <DropdownMenuItem onSelect={() => setNewFolderOpen(true)}><FolderPlus className="h-3.5 w-3.5" /> New folder</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setNewRequestOpen(true)}><FileText className="h-3.5 w-3.5" /> New request</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setNewEnvOpen(true)}><Globe className="h-3.5 w-3.5" /> New environment</DropdownMenuItem>
            </DropdownMenu>
            <DropdownMenu trigger={<IconBtn onClick={() => undefined} label="Project actions"><MoreHorizontal className="h-3.5 w-3.5" /></IconBtn>}>
              <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" /> Rename</DropdownMenuItem>
              <DropdownMenuItem destructive onSelect={() => setConfirmDel(true)}><Trash2 className="h-3.5 w-3.5" /> Delete</DropdownMenuItem>
            </DropdownMenu>
          </HoverActions>
        )}
      </div>
      {open && (
        <div>
          {envs.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-1 px-3 text-[10px] uppercase tracking-wide text-muted-foreground">
              <Globe className="h-3 w-3" />
              {envs.map((e) => (
                <button
                  key={e.path}
                  type="button"
                  onClick={() => setEditingEnvPath(e.path)}
                  className="rounded px-1 hover:bg-accent hover:text-foreground"
                  title="Edit environment"
                >
                  {e.name}
                </button>
              ))}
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
      <NewFolderDialog open={newFolderOpen} onClose={() => setNewFolderOpen(false)} parentPath={path} />
      <NewRequestDialog open={newRequestOpen} onClose={() => setNewRequestOpen(false)} parentPath={path} />
      <ConfirmDeleteDialog
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        entity="project"
        name={name}
        onConfirm={() => deleteProject(path)}
      />
      <NewEnvironmentDialog open={newEnvOpen} onClose={() => setNewEnvOpen(false)} projectPath={path} />
      {editingEnvPath && (
        <EditEnvironmentDialog
          open={editingEnvPath !== null}
          onClose={() => setEditingEnvPath(null)}
          envPath={editingEnvPath}
        />
      )}
    </div>
  );
}
