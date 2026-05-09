import type { HttpMethod } from '@/shared/types';
import { MethodPicker } from './MethodPicker';

interface Props {
  method: HttpMethod;
  url: string;
  onMethodChange: (m: HttpMethod) => void;
  onUrlChange: (u: string) => void;
}

export function UrlBar({ method, url, onMethodChange, onUrlChange }: Props) {
  return (
    <div className="flex gap-2">
      <MethodPicker value={method} onChange={onMethodChange} />
      <input
        type="text"
        value={url}
        onChange={(e) => onUrlChange(e.target.value)}
        placeholder="https://api.example.com/path"
        className="h-9 flex-1 rounded-md border border-border bg-background px-3 font-mono text-sm"
      />
    </div>
  );
}
