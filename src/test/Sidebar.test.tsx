import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Workspace } from '@/shared/types';

const makeWorkspace = (): Workspace => ({
  path: '/ws',
  name: 'My Workspace',
  projects: [
    {
      path: '/ws/api',
      name: 'My API',
      folders: [
        {
          path: '/ws/api/auth',
          name: 'auth',
          folders: [],
          requests: [
            { path: '/ws/api/auth/signup.req.json', name: 'Signup', type: 'http', method: 'POST' },
          ],
        },
      ],
      requests: [
        { path: '/ws/api/login.req.json', name: 'Login', type: 'http', method: 'POST' },
      ],
      environments: [
        { path: '/ws/api/environments/dev.env.json', name: 'dev' },
      ],
    },
  ],
});

const installStore = async (workspace: Workspace | null) => {
  vi.doMock('@/renderer/state/workspaceStore', () => ({
    useWorkspaceStore: ((selector: (s: unknown) => unknown) => selector({
      status: workspace ? 'loaded' : 'idle',
      workspace,
      error: null,
      init: vi.fn(),
      pickAndOpen: vi.fn(),
      forget: vi.fn(),
    })) as unknown,
  }));
};

describe('Sidebar', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('shows empty state when no workspace is loaded', async () => {
    await installStore(null);
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getByText(/no workspace/i)).toBeInTheDocument();
  });

  it('renders project name', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getByText('My API')).toBeInTheDocument();
  });

  it('shows root-level requests when project is expanded', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getByText('Login')).toBeInTheDocument();
  });

  it('shows folder name', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getByText('auth')).toBeInTheDocument();
  });

  it('reveals nested requests when folder is expanded', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    fireEvent.click(screen.getByText('auth'));
    expect(screen.getByText('Signup')).toBeInTheDocument();
  });

  it('shows the HTTP method badge for HTTP requests', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getAllByText('POST').length).toBeGreaterThanOrEqual(1);
  });
});
