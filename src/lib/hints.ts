// What a cell means, in the language of the page: "2026-07-01" is the 1st of July, "DE" is Germany.
import { locale, t } from "@/i18n";
import { COUNTRIES, LOCALES } from "@/lib/seedmill/data/locales";
import { COLOR_NAMES, CURRENCIES, FILE_WORDS, JOB_LEVELS, JOB_TITLES, PRODUCT_ADJECTIVES, PRODUCT_MATERIALS, PRODUCT_NOUNS } from "@/lib/seedmill/data/words";
import { compileDateFormat, parseDateInput } from "@/lib/seedmill/datefmt";
import type { FieldSpec, Value } from "@/lib/seedmill/types";
import { listExample } from "./examples";

export type Hint = (value: Value) => string | undefined;

// Resolve only the generator's built-in formats. Never infer an ambiguous date
// from the browser locale, or interpret text supplied in a custom pattern.
function dateHint(field: FieldSpec, lang: string): Hint | undefined {
  const pattern = String(field.options.format ?? "");
  if (pattern === "custom") return;
  const date = new Intl.DateTimeFormat(lang, {
    dateStyle: field.type === "time" ? undefined : "long",
    timeStyle: field.type === "date" ? undefined : pattern.endsWith("mm") || pattern.endsWith("mm A") ? "short" : "medium",
    timeZone: "UTC",
  });
  const months = new Map<string, string>();
  if (pattern.includes("MMM")) {
    const month = compileDateFormat(pattern.includes("MMMM") ? "MMMM" : "MMM");
    for (let m = 0; m < 12; m++) months.set(String(month(Date.UTC(2026, m, 1))), String(m + 1).padStart(2, "0"));
  }
  return (value) => {
    if (typeof value === "number" && (pattern === "X" || pattern === "x")) {
      const ms = value * (pattern === "X" ? 1000 : 1);
      return Number.isFinite(new Date(ms).getTime()) ? date.format(ms) : undefined;
    }
    if (typeof value !== "string") return;
    let text = value;
    if (field.type === "time") text = "1970-01-01 " + text;
    if (pattern.endsWith(" A")) {
      text = text.replace(/ (\d{1,2})(:[\d:]+) (AM|PM)$/, (_, h, rest, period) =>
        " " + String(Number(h) % 12 + (period === "PM" ? 12 : 0)).padStart(2, "0") + rest);
    }
    if (pattern === "MMM D, YYYY" || pattern === "D MMMM YYYY") {
      const [a, b, year] = text.replace(",", "").split(" ");
      const [day, month] = pattern === "MMM D, YYYY" ? [b, a] : [a, b];
      if (!day || !months.has(month)) return;
      text = `${year}-${months.get(month)}-${day.padStart(2, "0")}`;
    } else if (pattern === "YYYYMMDD") {
      text = text.replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
    } else if (pattern.startsWith("DD") || pattern.startsWith("MM")) {
      text = text.replace(/^(\d\d)[/.](\d\d)[/.](\d{4})/, pattern.startsWith("DD") ? "$3-$2-$1" : "$3-$1-$2");
    }
    const ms = parseDateInput(text);
    return Number.isFinite(ms) ? date.format(ms) : undefined;
  };
}

function listHints(source: string): Hint | undefined {
  const labels = listExample(source)?.split(/, |، |、/);
  if (!labels) return;
  const values = source.split("\n").map((line) => line.split("|")[0].trim());
  if (values.length !== labels.length) return;
  const hints = new Map(values.map((value, i) => [value, labels[i]]));
  return (value) => hints.get(String(value));
}

// Display glosses alongside raw, reproducible output. Look up only fixed lists
// and built-in types. Never send a custom value, formula or template to t().
function valueHint(field: FieldSpec, lang: string): Hint | undefined {
  switch (field.type) {
    case "custom_list":
      return listHints(String(field.options.values ?? ""));
    case "file_name": {
      const words = new Map(FILE_WORDS.map((word) => [word, t(word)]));
      return (value) => {
        const parts = String(value).split(".")[0].split(/[_-]/);
        const labels = parts.map((part) => words.get(part)).filter(Boolean);
        return labels.length ? labels.join(", ") : undefined;
      };
    }
    case "country": {
      const regions = new Intl.DisplayNames(lang, { type: "region" });
      const names = new Map<string, string>();
      for (const country of [...COUNTRIES, ...Object.values(LOCALES).map((l) => l.country)]) {
        const local = regions.of(country.alpha2);
        if (local) for (const id of [country.name, country.alpha2, country.alpha3]) names.set(id, local);
      }
      return (value) => names.get(String(value));
    }
    case "boolean":
      return (value) => value === true || value === 1 || value === "Yes" || value === "Y" ? t("Yes") : t("No");
    case "color":
      if (field.options.format === "name") {
        const colors = new Map(COLOR_NAMES.map((name) => [name, t(name)]));
        return (value) => colors.get(String(value));
      }
      return;
    case "job_title": {
      const jobs = new Map(JOB_TITLES.map((job) => [job, t(job)]));
      const levels = new Map(JOB_LEVELS.map((level) => [level, t(level)]));
      return (value) => {
        const text = String(value);
        const split = text.indexOf(" ");
        const level = levels.get(text.slice(0, split));
        const job = jobs.get(text.slice(split + 1));
        return level && job ? `${job}, ${level}` : jobs.get(text);
      };
    }
    case "product_name": {
      const features = new Map(PRODUCT_ADJECTIVES.map((key) => [key, t(key)]));
      const materials = new Map(PRODUCT_MATERIALS.map((key) => [key, t(key)]));
      const products = new Map(PRODUCT_NOUNS.map((key) => [key, t(key)]));
      return (value) => {
        const [feature, material, ...name] = String(value).split(" ");
        const product = products.get(name.join(" "));
        return product && materials.has(material) && features.has(feature)
          ? [product, materials.get(material), features.get(feature)].join(", ")
          : undefined;
      };
    }
    case "date":
    case "datetime":
    case "time":
      return dateHint(field, lang);
    case "currency": {
      const code = String(field.options.currency);
      const currency = Object.hasOwn(CURRENCIES, code) ? code : "USD";
      const number = new Intl.NumberFormat(lang, { style: "currency", currency });
      return (value) => typeof value === "number" ? number.format(value) : undefined;
    }
    case "percentage":
    case "latitude":
    case "longitude":
    case "integer":
    case "decimal": {
      const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 20 });
      return (value) => typeof value === "number" ? number.format(value) : undefined;
    }
  }
}

/** What the cells of a field mean. In English there is nothing to translate, so only machine formats get a hint. */
export function hintOf(field: FieldSpec): Hint {
  const hint = valueHint(field, locale());
  return (value) => {
    if (value === null) return;
    const said = hint?.(value);
    return said && said !== String(value) ? said : undefined;
  };
}
