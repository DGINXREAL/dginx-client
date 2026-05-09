import type { KeyValue } from '@/shared/types';
import { KeyValueRows } from './KeyValueRows';

interface Props {
  value: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  envVars?: Record<string, string>;
}

export function HeadersPanel({ value, onChange, envVars }: Props) {
  return <KeyValueRows rows={value} onChange={onChange} envVars={envVars} keyPlaceholder="Header" valuePlaceholder="Value" />;
}
