import { locale, plural, rtl, t } from "@/i18n";

const counts = new Map<string, Intl.NumberFormat>();

export function formatCount(n: number): string {
  const lang = locale();
  let number = counts.get(lang);
  if (!number) {
    number = new Intl.NumberFormat(lang);
    counts.set(lang, number);
  }
  return number.format(n);
}

// Only for values interpolated in a message. Never add direction controls to the data itself.
export function isolate(value: string): string {
  return rtl() ? `\u2068${value}\u2069` : value;
}

export function rowCount(n: number): string {
  return plural(n, "{number} row", "{number} rows", { number: formatCount(n) });
}

export function sizeEstimate(n: number, tables: number, bytes: number): string {
  const rows = rowCount(n);
  const size = formatBytes(bytes);
  return tables > 1
    ? t("{rows} in {tables} tables · about {size}", { rows, tables: formatCount(tables), size })
    : t("{rows} · about {size}", { rows, size });
}

function measure(value: number, unit: string, abbreviation: string, digits = 0): string {
  if (locale() === "en") return `${value.toFixed(digits)} ${abbreviation}`;
  return new Intl.NumberFormat(locale(), {
    style: "unit", unit, unitDisplay: "short", maximumFractionDigits: digits, minimumFractionDigits: digits,
  }).format(value);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return measure(bytes, "byte", "B");
  const units = ["kilobyte", "megabyte", "gigabyte", "terabyte"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return measure(value, units[unit], ["KB", "MB", "GB", "TB"][unit], value >= 100 ? 0 : 1);
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return measure(ms, "millisecond", "ms");
  const seconds = ms / 1000;
  if (seconds < 60) return measure(seconds, "second", "s", 1);
  const rounded = Math.round(seconds);
  return `${measure(Math.floor(rounded / 60), "minute", "min")} ${measure(rounded % 60, "second", "s")}`;
}

/** Copies text, falling back to a hidden text box where the Clipboard API is not available. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    box.remove();
    return ok;
  }
}
