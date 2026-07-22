// Display formatting. Storage stays UTC (SQLite datetime('now')); the UI
// shows Berlin local time because the operator works in Berlin.

export function formatBerlin(utc: string | null): string {
  if (!utc) return "";
  // SQLite gives "YYYY-MM-DD HH:MM:SS" (UTC, no zone marker); ISO strings pass through.
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(utc) ? utc.replace(" ", "T") + "Z" : utc;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return utc;
  const parts = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}
