/**
 * Asia/Karachi time helpers — the department displays everything in Pakistan
 * Standard Time (spec §11). Storage stays UTC (Prisma default).
 */
const TZ = "Asia/Karachi";

/** Midnight (00:00) today in Karachi, as a UTC Date — "new entries today". */
export function karachiDayStart(): Date {
  const now = new Date();
  // date part in Karachi
  const datePart = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now); // "2026-12-24"
  return new Date(`${datePart}T00:00:00+05:00`);
}

/** "24 Dec 2026, 3:45 PM" in Karachi time. */
export function fmtKarachi(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

/** "24 Dec 2026" in Karachi time. */
export function fmtKarachiDate(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

/** Value for <input type="datetime-local"> in Karachi local time. */
export function toKarachiInput(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Relative label for follow-up due dates: Overdue / Today / Tomorrow / 3d. */
export function dueLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const due = new Date(iso);
  const now = new Date();
  const diffMs = due.getTime() - now.getTime();
  const diffH = Math.round(diffMs / 3600_000);
  if (diffH < 0) return `Overdue by ${Math.abs(diffH) >= 24 ? `${Math.round(Math.abs(diffH) / 24)}d` : `${Math.abs(diffH)}h`}`;
  if (diffH < 24) return diffH <= 1 ? "Due now" : `Due in ${diffH}h`;
  return `Due in ${Math.round(diffH / 24)}d`;
}
