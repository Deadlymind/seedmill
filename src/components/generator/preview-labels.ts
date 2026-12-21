import { t } from "@/i18n";
import { COUNTRIES, LOCALES } from "@/lib/seedmill/data/locales";
import { COLOR_NAMES, CURRENCIES, JOB_LEVELS, JOB_TITLES, PRODUCT_ADJECTIVES, PRODUCT_MATERIALS, PRODUCT_NOUNS } from "@/lib/seedmill/data/words";
import { getFieldType } from "@/lib/seedmill/fields";
import type { FieldSpec, Value } from "@/lib/seedmill/types";
import { listExample } from "./examples";

type Hint = (value: Value) => string | undefined;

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
        return level && job ? `${job} · ${level}` : jobs.get(text);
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
          ? [product, materials.get(material), features.get(feature)].join(" · ")
          : undefined;
      };
    }
    case "date":
    case "datetime": {
      const date = new Intl.DateTimeFormat(lang, {
        dateStyle: "long", timeStyle: field.type === "datetime" ? "medium" : undefined, timeZone: "UTC",
      });
      return (value) => {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:[T ]\d\d:\d\d:\d\dZ?)?$/.test(value)) return;
        const ms = Date.parse(value.length === 10 ? value : value.replace(" ", "T").replace(/Z?$/, "Z"));
        return Number.isFinite(ms) ? date.format(ms) : undefined;
      };
    }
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

export function previewLabels(fields: FieldSpec[], lang: string) {
  return fields.map((field) => {
    const type = getFieldType(field.type);
    const label = type ? t(type.label) : undefined;
    const title = label && label !== field.name ? `${field.name} · ${label}` : field.name;
    const hint = valueHint(field, lang);
    return {
      title,
      label,
      description: hint,
      cell(value: Value) {
        if (value === null) return;
        const label = hint?.(value);
        if (label && label !== String(value)) return `${value} · ${label}`;
        return typeof value === "string" && value.length > 24 ? value : undefined;
      },
    };
  });
}
