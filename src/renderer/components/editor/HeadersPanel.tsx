import type { KeyValue } from '@/shared/types';
import { KeyValueRows } from './KeyValueRows';

interface Props {
  value: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
}

export function HeadersPanel({ value, onChange }: Props) {
  return <KeyValueRows rows={value} onChange={onChange} keyPlaceholder="Header" valuePlaceholder="Value" />;
}
