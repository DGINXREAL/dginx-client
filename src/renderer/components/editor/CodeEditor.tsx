import { useEffect, useMemo, useState } from 'react';
import CodeMirrorReact from '@uiw/react-codemirror';
import { EditorView } from '@codemirror/view';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { graphql } from 'cm6-graphql';
import { linter } from '@codemirror/lint';
import { useThemeStore } from '@/renderer/state/themeStore';
import { cn } from '@/renderer/lib/cn';
import { editorThemeDark, editorThemeLight } from './editorTheme';

export type CodeEditorLanguage = 'json' | 'graphql' | 'text';

interface Props {
  value: string;
  onChange?: (v: string) => void;
  language: CodeEditorLanguage;
  wrap?: boolean;
  className?: string;
  placeholder?: string;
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

export function CodeEditor({ value, onChange, language, wrap = true, className, placeholder }: Props) {
  const isDark = useIsDark();
  const readOnly = onChange === undefined;

  const extensions = useMemo(() => {
    const exts = [];
    if (language === 'json') {
      exts.push(json());
      exts.push(linter(jsonParseLinter()));
    } else if (language === 'graphql') {
      exts.push(graphql());
    }
    if (wrap) exts.push(EditorView.lineWrapping);
    return exts;
  }, [language, wrap]);

  return (
    <CodeMirrorReact
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      editable={!readOnly}
      theme={isDark ? editorThemeDark : editorThemeLight}
      extensions={extensions}
      placeholder={placeholder}
      className={cn('h-full overflow-hidden rounded-md border border-border', className)}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLine: true,
        highlightActiveLineGutter: true,
        bracketMatching: true,
        foldGutter: false,
        autocompletion: false,
        searchKeymap: true,
        history: true,
      }}
    />
  );
}
