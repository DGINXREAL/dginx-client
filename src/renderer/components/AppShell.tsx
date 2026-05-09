import { Panel, Group as PanelGroup, Separator as PanelResizeHandle } from 'react-resizable-panels';
import { ThemeToggle } from './ThemeToggle';
import { Sidebar } from './Sidebar';
import { TabBar } from './TabBar';
import { RequestEditor } from './RequestEditor';

export function AppShell() {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
        <span className="text-sm font-semibold">dginxClient</span>
        <ThemeToggle />
      </header>
      <div className="flex-1 overflow-hidden">
        <PanelGroup orientation="horizontal">
          <Panel defaultSize={22} minSize={15}>
            <div data-testid="app-sidebar" className="h-full border-r border-border">
              <Sidebar />
            </div>
          </Panel>
          <PanelResizeHandle className="w-px bg-border data-[resize-handle-state=hover]:bg-ring" />
          <Panel defaultSize={78}>
            <PanelGroup orientation="vertical">
              <Panel defaultSize={50} minSize={20}>
                <section data-testid="app-request" className="flex h-full flex-col">
                  <TabBar />
                  <div className="flex-1 overflow-hidden">
                    <RequestEditor />
                  </div>
                </section>
              </Panel>
              <PanelResizeHandle className="h-px bg-border data-[resize-handle-state=hover]:bg-ring" />
              <Panel defaultSize={50} minSize={20}>
                <section data-testid="app-response" className="h-full overflow-auto p-3 text-sm text-muted-foreground">
                  Response viewer (placeholder)
                </section>
              </Panel>
            </PanelGroup>
          </Panel>
        </PanelGroup>
      </div>
    </div>
  );
}
