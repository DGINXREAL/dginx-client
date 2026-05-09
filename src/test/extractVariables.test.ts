import { describe, it, expect } from 'vitest';
import { extractVariables } from '@/renderer/lib/extractVariables';

describe('extractVariables', () => {
  it('returns empty when no placeholders', () => {
    expect(extractVariables('https://api.example.com/x')).toEqual([]);
  });

  it('extracts a single variable', () => {
    expect(extractVariables('{{baseUrl}}/login')).toEqual(['baseUrl']);
  });

  it('extracts multiple distinct variables', () => {
    expect(extractVariables('{{a}}/{{b}}-{{c}}')).toEqual(['a', 'b', 'c']);
  });

  it('deduplicates repeated variables', () => {
    expect(extractVariables('{{a}}/{{a}}/{{a}}')).toEqual(['a']);
  });

  it('ignores tokens with whitespace inside the braces', () => {
    expect(extractVariables('{{ x }}')).toEqual([]);
  });
});
