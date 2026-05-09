import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('App', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.defineProperty(window, 'api', {
      value: {
        ping: vi.fn().mockResolvedValue('pong'),
        workspace: {
          getSavedPath: vi.fn().mockResolvedValue(null),
          pickAndOpen: vi.fn(),
          openByPath: vi.fn(),
          forget: vi.fn(),
          onChange: vi.fn(() => () => undefined),
        },
      },
      writable: true,
      configurable: true,
    });
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({
      matches: false, media: q,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
      onchange: null,
    } as unknown as MediaQueryList));
  });

  it('shows the workspace picker on first launch', async () => {
    const { App } = await import('@/renderer/App');
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /choose folder/i })).toBeInTheDocument();
    });
  });

  it('does not render the AppShell on the picker screen', async () => {
    const { App } = await import('@/renderer/App');
    render(<App />);
    // We are on picker, not shell.
    expect(screen.queryByTestId('app-sidebar')).not.toBeInTheDocument();
  });
});
