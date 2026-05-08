import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('react-resizable-panels', () => ({
  Group: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Panel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Separator: () => <div />,
}));

describe('App', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.defineProperty(window, 'api', {
      value: { ping: vi.fn().mockResolvedValue('pong') },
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

  it('renders the three-pane shell', async () => {
    const { App } = await import('@/renderer/App');
    render(<App />);
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('app-request')).toBeInTheDocument();
    expect(screen.getByTestId('app-response')).toBeInTheDocument();
  });

  it('renders the theme toggle', async () => {
    const { App } = await import('@/renderer/App');
    render(<App />);
    expect(screen.getByRole('button', { name: /theme/i })).toBeInTheDocument();
  });
});
