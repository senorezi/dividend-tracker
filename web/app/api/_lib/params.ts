// Query strings for the API routes. (Folders starting with "_" aren't routes.)

/** URLSearchParams -> a plain object; a parameter given twice keeps its first value. */
export function paramsOf(searchParams: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of searchParams) if (!(key in out)) out[key] = value;
  return out;
}
