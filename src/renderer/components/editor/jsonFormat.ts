export type FormatResult =
  | { ok: true; value: string }
  | { ok: false; message: string };

export const jsonFormat = (raw: string): FormatResult => {
  try {
    return { ok: true, value: JSON.stringify(JSON.parse(raw), null, 2) };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, message };
  }
};
