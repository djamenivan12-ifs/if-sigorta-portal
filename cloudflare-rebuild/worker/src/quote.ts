// Mirrors the source year-based insurer age rule at Istanbul's date boundary.
export function quoteAge(birthDate: string, issueDate = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const parsed = new Date(birthDate + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birthDate) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(issueDate);
  const part = (name: string) => parts.find(p => p.type === name)?.value ?? "";
  const today = part("year") + "-" + part("month") + "-" + part("day");
  const age = Number(part("year")) - Number(birthDate.slice(0, 4));
  return birthDate <= today && age >= 0 && age <= 120 ? age : null;
}
