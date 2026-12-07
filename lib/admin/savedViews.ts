export type ViewArea = "dossiers" | "paiements";
export type SavedView = { name: string; filters: Record<string, string> };
export const MAX_SAVED_VIEWS = 8;

export function savedFilters(area: ViewArea, input: Record<string, unknown>) {
  const keys = area === "dossiers"
    ? ["status", "agent", "source", "duration", "nationality", "dateFrom", "dateTo"]
    : ["status"];
  const result: Record<string, string> = {};
  for (const key of keys) {
    const value = input[key];
    if (typeof value === "string" && value.trim() && value.length <= 100) result[key] = value.trim();
  }
  return result;
}

export function readSavedViews(area: ViewArea, raw: string): SavedView[] {
  try {
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values)) return [];
    return values.flatMap((value): SavedView[] => {
      if (!value || typeof value.name !== "string" || !value.name.trim() || !value.filters || typeof value.filters !== "object" || Array.isArray(value.filters)) return [];
      const filters = savedFilters(area, value.filters);
      return Object.keys(filters).length ? [{ name: value.name.trim().slice(0, 40), filters }] : [];
    }).slice(0, MAX_SAVED_VIEWS);
  } catch { return []; }
}

export function viewUrl(area: ViewArea, filters: Record<string, string>) {
  const query = new URLSearchParams(filters).toString();
  return `/admin/${area}${query ? `?${query}` : ""}`;
}
