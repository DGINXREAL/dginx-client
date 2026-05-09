const PATTERN = /\{\{(\w+)\}\}/g;

export const extractVariables = (text: string): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  PATTERN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PATTERN.exec(text)) !== null) {
    if (!seen.has(m[1])) {
      seen.add(m[1]);
      out.push(m[1]);
    }
  }
  return out;
};
