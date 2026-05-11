import { Fragment } from 'react';

export interface Segment {
  text: string;
  match: boolean;
}

export function splitByQuery(text: string, query: string): Segment[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) return [{ text, match: false }];

  const lower = text.toLowerCase();
  const segments: Segment[] = [];
  let cursor = 0;
  let idx = lower.indexOf(normalized, cursor);
  while (idx !== -1) {
    if (idx > cursor) segments.push({ text: text.slice(cursor, idx), match: false });
    segments.push({ text: text.slice(idx, idx + normalized.length), match: true });
    cursor = idx + normalized.length;
    idx = lower.indexOf(normalized, cursor);
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments.length > 0 ? segments : [{ text, match: false }];
}

interface Props {
  text: string;
  query: string;
}

export function Highlighted({ text, query }: Props) {
  const segments = splitByQuery(text, query);
  return (
    <>
      {segments.map((seg, i) =>
        seg.match ? (
          <span key={i} className="rounded-sm bg-amber-300/50 dark:bg-amber-500/40">
            {seg.text}
          </span>
        ) : (
          <Fragment key={i}>{seg.text}</Fragment>
        ),
      )}
    </>
  );
}
