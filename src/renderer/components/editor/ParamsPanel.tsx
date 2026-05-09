import type { KeyValue } from '@/shared/types';
import { KeyValueRows } from './KeyValueRows';

interface Props {
  value: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
}

export function ParamsPanel({ value, onChange }: Props) {
  return <KeyValueRows rows={value} onChange={onChange} keyPlaceholder="param" valuePlaceholder="value" />;
}
