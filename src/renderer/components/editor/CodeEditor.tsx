import { useEffect, useMemo, useRef, useState } from 'react';
import CodeMirrorReact from '@uiw/react-codemirror';
import { EditorView, hoverTooltip } from '@codemirror/view';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { graphql, updateSchema } from 'cm6-graphql';
import { linter } from '@codemirror/lint';
import { autocompletion } from '@codemirror/autocomplete';
import type { GraphQLSchema } from 'graphql';
import { useThemeStore } from '@/renderer/state/themeStore';
import { cn } from '@/renderer/lib/cn';
import { editorThemeDark, editorThemeLight } from './editorTheme';
import { buildVariablesCompletionSource } from './variablesCompletion';

export type CodeEditorLanguage = 'json' | 'graphql' | 'text';

interface Props {
  value: string;
  onChange?: (v: string) => void;
  language: CodeEditorLanguage;
  wrap?: boolean;
  className?: string;
  placeholder?: string;
  /** When provided, hovering a {{var}} token shows a tooltip with the resolved value. */
  envVars?: Record<string, string>;
  /** GraphQL schema for autocomplete (only used when language === 'graphql'). */
  schema?: GraphQLSchema;
  /** When set on a JSON editor, drives variable-name + value autocomplete from this query. */
  query?: string;
}

const useIsDark = (): boolean => {
  const theme = useThemeStore((s) => s.theme);
  const [systemDark, setSystemDark] = useState(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return theme === 'dark' || (theme === 'system' && systemDark);
};

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

const buildVariableHover = (vars: Record<string, string>) =>
  hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    const text = line.text;
    const offset = pos - line.from;
    PLACEHOLDER.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = PLACEHOLDER.exec(text)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      if (offset >= start && offset <= end) {
        const name = m[1];
        const value = vars[name];
        return {
          pos: line.from + start,
          end: line.from + end,
          above: true,
          create() {
            const dom = document.createElement('div');
            dom.className = 'cm-var-tooltip';
            dom.style.padding = '6px 8px';
            dom.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
            dom.style.fontSize = '12px';
            dom.style.borderRadius = '6px';
            dom.style.border = '1px solid hsl(var(--border))';
            dom.style.backgroundColor = 'hsl(var(--background))';
            dom.style.color = 'hsl(var(--foreground))';
            dom.style.maxWidth = '420px';
            dom.style.whiteSpace = 'pre-wrap';
            dom.style.wordBreak = 'break-all';
            if (value !== undefined) {
              dom.textContent = `${name}: ${value}`;
            } else {
              dom.textContent = `${name}: unresolved`;
              dom.style.color = 'hsl(0 84% 60%)';
            }
            return { dom };
          },
        };
      }
    }
    return null;
  });

export function CodeEditor({ value, onChange, language, wrap = true, className, placeholder, envVars, schema, query }: Props) {
  const isDark = useIsDark();
  const readOnly = onChange === undefined;
  const viewRef = useRef<EditorView | null>(null);
  const initialSchemaRef = useRef<GraphQLSchema | undefined>(schema);
  const queryRef = useRef<string>(query ?? '');
  const schemaRef = useRef<GraphQLSchema | undefined>(schema);

  useEffect(() => { queryRef.current = query ?? ''; }, [query]);
  useEffect(() => { schemaRef.current = schema; }, [schema]);

  const extensions = useMemo(() => {
    const exts = [];
    if (language === 'json') {
      exts.push(json());
      exts.push(linter(jsonParseLinter()));
      if (query !== undefined) {
        const source = buildVariablesCompletionSource(() => queryRef.current, () => schemaRef.current);
        exts.push(autocompletion({ override: [source] }));
      }
    } else if (language === 'graphql') {
      exts.push(graphql(initialSchemaRef.current));
    }
    if (wrap) exts.push(EditorView.lineWrapping);
    if (envVars) exts.push(buildVariableHover(envVars));
    return exts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, wrap, envVars, query !== undefined]);

  useEffect(() => {
    if (language !== 'graphql') return;
    const view = viewRef.current;
    if (!view) return;
    updateSchema(view, schema);
  }, [schema, language]);

  return (
    <CodeMirrorReact
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      editable={!readOnly}
      theme={isDark ? editorThemeDark : editorThemeLight}
      extensions={extensions}
      placeholder={placeholder}
      onCreateEditor={(view) => { viewRef.current = view; }}
      className={cn('h-full overflow-hidden rounded-md border border-border', className)}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLine: true,
        highlightActiveLineGutter: true,
        bracketMatching: true,
        foldGutter: false,
        autocompletion: true,
        searchKeymap: true,
        history: true,
      }}
    />
  );
}
