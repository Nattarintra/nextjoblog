const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DISPLAY_LOCALE = "en-GB";
const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const DATE_TIME_PARTS = ["year", "month", "day", "hour", "minute", "second"] as const;

function dateTimeParts(value: Date, timeZone: string): Record<(typeof DATE_TIME_PARTS)[number], number> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  return Object.fromEntries(
    DATE_TIME_PARTS.map((part) => [part, Number(parts.find(({ type }) => type === part)?.value)]),
  ) as Record<(typeof DATE_TIME_PARTS)[number], number>;
}

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Calendar date (YYYY-MM-DD) of `now` in the given IANA time zone. */
export function todayInTimeZone(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Convert a local wall-clock date/time without using the host machine timezone. */
export function localDateTimeToUtc(isoDate: string, hour: number, timeZone: string): Date {
  if (!isValidIsoDate(isoDate) || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError("Invalid local date/time");
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  const wallClockMs = Date.UTC(year, month - 1, day, hour);
  const initialParts = dateTimeParts(new Date(wallClockMs), timeZone);
  const initialOffsetMs =
    Date.UTC(
      initialParts.year,
      initialParts.month - 1,
      initialParts.day,
      initialParts.hour,
      initialParts.minute,
      initialParts.second,
    ) - wallClockMs;
  return new Date(wallClockMs - initialOffsetMs);
}

/** "17 Nov 2026" for a valid ISO date; returns the input unchanged otherwise. */
export function formatDisplayDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  return DISPLAY_DATE_FORMATTER.format(new Date(`${isoDate}T00:00:00Z`));
}

/** Local-time Date for a valid ISO date (no UTC shift), for calendar widgets. */
export function isoToLocalDate(isoDate: string): Date | undefined {
  if (!isValidIsoDate(isoDate)) return undefined;
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** Inverse of `isoToLocalDate`: YYYY-MM-DD from a local-time Date. */
export function localDateToIso(date: Date): string {
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}
