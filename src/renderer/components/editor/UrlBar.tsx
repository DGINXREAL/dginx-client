import type { HttpMethod } from '@/shared/types';
import { MethodPicker } from './MethodPicker';
import { VariableTooltip } from '@/renderer/components/ui/VariableTooltip';

interface Props {
  method: HttpMethod;
  url: string;
  onMethodChange: (m: HttpMethod) => void;
  onUrlChange: (u: string) => void;
  methodDisabled?: boolean;
  envVars?: Record<string, string>;
}

export function UrlBar({ method, url, onMethodChange, onUrlChange, methodDisabled = false, envVars = {} }: Props) {
  return (
    <div className="flex gap-2">
      <MethodPicker value={method} onChange={onMethodChange} disabled={methodDisabled} />
      <VariableTooltip className="flex-1" text={url} vars={envVars}>
        <input
          type="text"
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="https://api.example.com/path"
          className="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-sm"
        />
      </VariableTooltip>
    </div>
  );
}
