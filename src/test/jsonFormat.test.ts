import { describe, it, expect } from 'vitest';
import { jsonFormat } from '@/renderer/components/editor/jsonFormat';

describe('jsonFormat', () => {
  it('pretty-prints valid JSON', () => {
    const r = jsonFormat('{"a":1,"b":2}');
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value).toBe('{\n  "a": 1,\n  "b": 2\n}');
  });

  it('preserves nested arrays and objects', () => {
    const r = jsonFormat('{"x":[1,2,{"y":"z"}]}');
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value).toContain('"x": [');
    expect(r.value).toContain('"y": "z"');
  });

  it('returns ok:false with message on invalid JSON', () => {
    const r = jsonFormat('not json');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(typeof r.message).toBe('string');
    expect(r.message.length).toBeGreaterThan(0);
  });
});
