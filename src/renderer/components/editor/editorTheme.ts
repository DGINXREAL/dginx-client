import { EditorView } from '@codemirror/view';

const themeBase = (kind: 'light' | 'dark') =>
  EditorView.theme(
    {
      '&': {
        backgroundColor: 'hsl(var(--background))',
        color: 'hsl(var(--foreground))',
        fontSize: '12px',
        height: '100%',
      },
      '.cm-scroller': {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      },
      '.cm-gutters': {
        backgroundColor: 'hsl(var(--muted))',
        color: 'hsl(var(--muted-foreground))',
        border: 'none',
      },
      '.cm-activeLine': {
        backgroundColor: 'hsl(var(--accent) / 0.4)',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'hsl(var(--accent) / 0.4)',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: 'hsl(var(--foreground))',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: 'hsl(var(--accent))',
      },
      '.cm-tooltip': {
        backgroundColor: 'hsl(var(--background))',
        border: '1px solid hsl(var(--border))',
        color: 'hsl(var(--foreground))',
      },
      '.cm-panels': {
        backgroundColor: 'hsl(var(--muted))',
        color: 'hsl(var(--foreground))',
      },
      '.cm-panel input, .cm-panel button': {
        backgroundColor: 'hsl(var(--background))',
        color: 'hsl(var(--foreground))',
        border: '1px solid hsl(var(--border))',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        padding: '0 4px',
      },
    },
    { dark: kind === 'dark' },
  );

export const editorThemeLight = themeBase('light');
export const editorThemeDark = themeBase('dark');
