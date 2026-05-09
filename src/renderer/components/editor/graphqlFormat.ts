import { parse, print } from 'graphql';

export type FormatResult =
  | { ok: true; value: string }
  | { ok: false; message: string };

export const graphqlFormat = (raw: string): FormatResult => {
  try {
    return { ok: true, value: print(parse(raw)) };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, message };
  }
};
