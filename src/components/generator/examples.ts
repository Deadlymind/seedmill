import { locale, t } from "@/i18n";

// Only these complete built-in lists have a translated explanation. The underlying
// strings, weights, edited values and generated cells must stay byte-for-byte intact.
const examples = new Map([
  ["low\nmedium | 3\nhigh", "low, medium, high"],
  ["free | 6\npro | 3\nteam | 1", "free, pro, team"],
  ["pending | 2\npaid | 5\nshipped | 6\ndelivered | 10\nrefunded | 1", "pending, paid, shipped, delivered, refunded"],
  ["Home\nOffice\nOutdoor\nKitchen\nTravel\nAudio", "Home, Office, Outdoor, Kitchen, Travel, Audio"],
  ["news\nhow-to\nopinion\nrelease notes\ninterview", "news, how-to, opinion, release notes, interview"],
  ["ok | 40\nwarn | 3\nerror | 1", "ok, warn, error"],
  ["Engineering | 5\nSales | 3\nMarketing | 2\nSupport | 3\nFinance | 1\nPeople | 1", "Engineering, Sales, Marketing, Support, Finance, People"],
]);

export function listExample(values: string): string | undefined {
  const key = examples.get(values);
  return key && locale() !== "en" ? t(key) : undefined;
}

// Format examples also show the exact string the selected machine format produces.
export function optionLabel(type: string, value: string, label: string): string {
  const lang = locale();
  if (lang === "en") return label;
  if (type === "boolean" && value !== "bit") {
    return `${value === "boolean" ? t("True / false") : t("Yes or no")} (${label})`;
  }
  if (type === "color" && value === "name") return `${t("Name")} (${t("Teal")} · Teal)`;
  if (type === "date" && (value === "MMM D, YYYY" || value === "D MMMM YYYY")) {
    const date = new Intl.DateTimeFormat(lang, { dateStyle: value === "MMM D, YYYY" ? "medium" : "long", timeZone: "UTC" });
    return `${label} · ${date.format(Date.UTC(2026, 2, 9))}`;
  }
  if (type === "currency" && /^[A-Z]{3}$/.test(value)) {
    const currency = new Intl.DisplayNames(lang, { type: "currency" }).of(value);
    if (currency && currency !== value) return `${value} · ${currency}`;
  }
  return t(label);
}

export function pickerExample(example: string): string {
  if (example === "true / false" && locale() !== "en") return t("True / false");
  return t(example);
}
