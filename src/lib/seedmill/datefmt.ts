/** Date formatting with moment-style tokens. Everything is UTC so output never depends on the machine's time zone. */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const TOKEN = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|ss|SSS|A|a|X|x/g;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** A function that formats epoch milliseconds with `format`. */
export function compileDateFormat(format: string): (ms: number) => string | number {
  // Unix timestamps come out as numbers, so JSON and SQL get a number and not a quoted string.
  if (format === "X") return (ms) => Math.floor(ms / 1000);
  if (format === "x") return (ms) => ms;
  const date = new Date(0);
  return (ms) => {
    date.setTime(ms);
    return format.replace(TOKEN, (token, literal: string | undefined) => {
      if (literal !== undefined) return literal;
      switch (token) {
        case "YYYY": return pad(date.getUTCFullYear(), 4);
        case "YY": return pad(date.getUTCFullYear() % 100);
        case "MMMM": return MONTHS[date.getUTCMonth()];
        case "MMM": return MONTHS[date.getUTCMonth()].slice(0, 3);
        case "MM": return pad(date.getUTCMonth() + 1);
        case "M": return String(date.getUTCMonth() + 1);
        case "DD": return pad(date.getUTCDate());
        case "D": return String(date.getUTCDate());
        case "dddd": return DAYS[date.getUTCDay()];
        case "ddd": return DAYS[date.getUTCDay()].slice(0, 3);
        case "HH": return pad(date.getUTCHours());
        case "H": return String(date.getUTCHours());
        case "hh": return pad(date.getUTCHours() % 12 || 12);
        case "h": return String(date.getUTCHours() % 12 || 12);
        case "mm": return pad(date.getUTCMinutes());
        case "ss": return pad(date.getUTCSeconds());
        case "SSS": return pad(date.getUTCMilliseconds(), 3);
        case "A": return date.getUTCHours() < 12 ? "AM" : "PM";
        case "a": return date.getUTCHours() < 12 ? "am" : "pm";
        case "X": return String(Math.floor(ms / 1000));
        case "x": return String(ms);
        default: return token;
      }
    });
  };
}

/**
 * Parses `YYYY-MM-DD`, `YYYY-MM-DDTHH:mm` or `YYYY-MM-DDTHH:mm:ss` as UTC.
 * Returns NaN when the text is not a date.
 */
export function parseDateInput(text: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text.trim());
  if (!m) return NaN;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  // Date.UTC treats years 0 to 99 as 1900 to 1999.
  if (+m[1] < 100) return new Date(ms).setUTCFullYear(+m[1]);
  return ms;
}

/** Parses `HH:mm` or `HH:mm:ss` into seconds since midnight, or NaN. */
export function parseTimeInput(text: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
  if (!m) return NaN;
  const h = +m[1];
  const min = +m[2];
  const s = +(m[3] ?? 0);
  if (h > 23 || min > 59 || s > 59) return NaN;
  return h * 3600 + min * 60 + s;
}
