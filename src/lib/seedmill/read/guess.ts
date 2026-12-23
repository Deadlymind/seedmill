import { defaultOptions } from "../fields";
import type { Options, Value } from "../types";
import { type Fact, type FactKind, type FactTable, type ReadColumn, type Said, spoken } from "./facts";
import { obey } from "./rules";

/** Chooses a field type for a column from what is known about it, and says why. */

interface Guess {
  type: string;
  options?: Options;
  why: Said;
}

interface About {
  /** The table in lower-case words. */
  table: string;
  facts: readonly Fact[];
}

const said = (text: string, values?: Said["values"]): Said => ({ text, values });
const BY_NAME = said("The name says so.");
const ISO = "YYYY-MM-DD[T]HH:mm:ss[Z]";

const PEOPLE = /\b(users?|customers?|people|persons?|employees?|staff|members?|contacts?|clients?|students?|pupils?|patients?|doctors?|teachers?|authors?|accounts?|profiles?|leads?|guests?|drivers?|players?|subscribers?|attendees?|participants?|kunden?|benutzer|mitarbeiter|personen|utilisateurs?|usuarios?|clientes?)\b/;
const THINGS = /\b(products?|items?|articles?|goods|inventory|catalogu?e?|produkte?|artikel|produits?|productos?)\b/;
const FIRMS = /\b(compan(y|ies)|organi[sz]ations?|suppliers?|vendors?|firms?|brands?|manufacturers?|merchants?|firmen|lieferanten|entreprises?|empresas?)\b/;

/** A type with its settings, and the empty settings. */
const take = (type: string, options?: Options): Omit<Guess, "why"> => ({ type, options });
/** Whether some rows of a definition are to be blank. */
const gapsIn = (fact: Fact): boolean => fact.nullable && fact.kind !== "unknown" && (fact.gaps ?? (fact.declared !== undefined && /\?|null/i.test(fact.declared)));
const NONE: Options = {};

/** What a name usually holds. The first match counts, so special cases stand before general ones. */
const NAMES: [RegExp, (fact: Fact, about: About) => Omit<Guess, "why"> | null][] = [
  [/\b(ip ?v6)\b/, () => ({ type: "ipv6" })],
  [/\bip( ?v4)?( addr(ess)?)?$/, () => ({ type: "ipv4" })],
  [/\bmac( addr(ess)?)?$/, () => ({ type: "mac" })],
  [/\buser ?agent\b/, () => ({ type: "user_agent" })],
  [/\be ?mail\b|\bcorreo\b|\bcourriel\b/, () => ({ type: "email" })],
  [/\b(user ?name|login( name)?|handle|nick ?name|screen ?name|benutzer ?name)$/, () => ({ type: "username" })],
  [/\b(first|given|fore|christian) ?name$|^f ?name$|\bvorname$|\bprenom$|^nombre$/, () => ({ type: "first_name" })],
  [/\b(last|family|sur|second) ?name$|^l ?name$|\bnachname$|\bapellidos?$|^nom$/, () => ({ type: "last_name" })],
  [/\b(phone|mobile|tel|telephone|telefono?|handy|cell|fax)( ?(number|no|nr|nummer))?$/, () => ({ type: "phone" })],
  [/\b(company|organi[sz]ation|employer|firm|firma|entreprise|empresa|vendor|supplier|manufacturer|merchant)( ?name)?$/, () => ({ type: "company" })],
  [/\b(job ?title|job|position|occupation|profession|beruf|puesto)$/, () => ({ type: "job_title" })],
  [/\b(file ?name|file|attachment|document)$/, () => ({ type: "file_name" })],
  [/\b(avatar|image|photo|picture|thumbnail|logo|cover|icon)( ?(url|uri|link|src))?$/, () => ({ type: "url", options: { kind: "image" } })],
  [/\b(website|homepage|domain|webseite|site)( url)?$/, () => ({ type: "url", options: { kind: "domain" } })],
  [/\b(url|uri|link|href|permalink)$/, () => ({ type: "url", options: { kind: "page" } })],
  [/\b(street|strasse|address|addr|adresse|direccion|calle|rue)( ?(line)? ?[12])?$|\bstreet address$/, () => ({ type: "street_address" })],
  [/\b(city|town|ort|stadt|ville|ciudad|municipality)$/, () => ({ type: "city" })],
  [/\b(zip|plz|postcode|postleitzahl)( ?code)?$|\b(post|postal) ?code$|\bcode postal$|\bcodigo postal$|^postal$/, () => ({ type: "postal_code" })],
  [/\b(country|land|pays|pais|nationality)( ?(code|iso))?$/, (fact) => ({ type: "country", options: { source: "random", ...(fact.length === 2 || (fact.length === undefined && /code|iso/.test(spoken(fact.name))) ? { format: "alpha2" } : fact.length === 3 ? { format: "alpha3" } : {}) } })],
  [/\b(region|province|county|bundesland|provincia|state code)$/, (fact) => ({ type: "region", options: fact.length !== undefined && fact.length <= 3 ? { format: "code" } : NONE })],
  [/\blat(itude)?$|\bbreitengrad$/, () => ({ type: "latitude" })],
  [/\b(lng|lon|long|longitude)$|\blangengrad$/, () => ({ type: "longitude" })],
  [/\b(birth ?(date|day)|date of birth|dob|geburtsdatum|geburtstag|fecha nacimiento)$/, () => ({ type: "date", options: { from: "1945-01-01", to: "2008-12-31" } })],
  [/\b(colou?r|farbe|couleur)$/, () => ({ type: "color", options: { format: "name" } })],
  [/\b(currency|wahrung|devise|moneda)( ?code)?$/, () => ({ type: "custom_list", options: { values: "USD | 5\nEUR | 4\nGBP | 2\nJPY" } })],
  [/\b(gender|sex|geschlecht)$/, (fact) => ({ type: "custom_list", options: { values: (fact.length ?? 99) < 6 ? "F | 49\nM | 49\nX | 2" : "female | 49\nmale | 49\nnon-binary | 2" } })],
  [/\b(lang|language|sprache|langue|idioma)( ?code)?$/, () => ({ type: "custom_list", options: { values: "en | 5\nde | 2\nfr | 2\nes | 2" } })],
  [/\blocale$/, () => ({ type: "custom_list", options: { values: "en-US | 5\nen-GB | 2\nde-DE | 2\nfr-FR | 2" } })],
  [/\b(time ?zone|tz)$/, () => ({ type: "custom_list", options: { values: "UTC\nEurope/Berlin\nAmerica/New_York\nAsia/Tokyo" } })],
  [/\bpriority$/, () => ({ type: "custom_list", options: { values: "low | 3\nmedium | 5\nhigh | 2" } })],
  [/\b(plan|tier|subscription)$/, () => ({ type: "custom_list", options: { values: "free | 6\npro | 3\nteam | 1" } })],
  [/\brole$/, () => ({ type: "custom_list", options: { values: "member | 8\neditor | 2\nadmin | 1" } })],
  // A state beside a town or a ZIP code is a place.
  [/\bstate$/, (fact, { facts }) => (fact.length !== undefined && fact.length <= 3 ? take("region", { format: "code" }) : facts.some((other) => /\b(city|town|zip|postal|post ?code)\b/.test(spoken(other.name))) ? take("region") : take("custom_list", { values: "active | 6\npending | 3\nclosed | 1" }))],
  [/\b(status|stage|phase)$/, () => ({ type: "custom_list", options: { values: "active | 6\npending | 3\nclosed | 1" } })],
  [/\b(department|abteilung|dept)$/, () => ({ type: "custom_list", options: { values: "Engineering | 4\nSales | 3\nSupport | 3\nFinance | 1" } })],
  [/\b(size|grosse)$/, () => ({ type: "custom_list", options: { values: "S\nM | 2\nL | 2\nXL" } })],
  [/\b(rating|stars)$/, (fact) => ({ type: fact.kind === "integer" ? "integer" : "decimal", options: { min: 1, max: 5, ...(fact.kind === "integer" ? {} : { decimals: 1 }) } })],
  [/\b(percent|percentage|pct|prozent|humidity|discount|tax rate|vat rate)$/, () => ({ type: "percentage" })],
  [/\b(price|amount|cost|fee|total|sub ?total|tax|balance|revenue|budget|preis|betrag|summe|kosten|prix|montant|precio|importe)$/, () => ({ type: "currency" })],
  [/\b(salary|wage|income|gehalt|salaire|salario)$/, (fact) => (fact.kind === "integer" ? take("integer", { min: 28000, max: 160000, distribution: "normal", mean: 62000, stddev: 19000 }) : take("currency", { min: 28000, max: 160000 }))],
  [/\b(qty|quantity|menge|anzahl|quantite|cantidad)$/, () => ({ type: "integer", options: { min: 1, max: 10 } })],
  [/\b(stock|inventory|lager|bestand)$/, () => ({ type: "integer", options: { min: 0, max: 500 } })],
  [/\b(age|alter|edad)$/, () => ({ type: "integer", options: { min: 18, max: 90 } })],
  [/\b(year|jahr|annee|ano)$/, () => ({ type: "integer", options: { min: 1990, max: 2026 } })],
  [/\btemp(erature)?( c| celsius)?$/, () => ({ type: "decimal", options: { min: -10, max: 40, decimals: 1, distribution: "normal", mean: 18, stddev: 6 } })],
  [/\b(sku|code|reference|ref|serial( ?(number|no))?|barcode|tracking( ?(number|no))?|coupon|voucher)$/, () => ({ type: "regex", options: { pattern: "[A-Z]{3}-\\d{5}" } })],
  [/\b(token|hash|secret|checksum|digest|signature|sha ?\d*|md5|password|api ?key|fingerprint)$/, (fact) => ({ type: "hex", options: { length: Math.min(fact.length ?? 32, 64) } })],
  [/\bslug$/, (fact, { facts }) => {
    // It is made from the title. Where the title is blank there would be none.
    const from = facts.find((other) => /\b(title|name|headline)$/.test(spoken(other.name)) && (gapsIn(fact) || !gapsIn(other)))?.name;
    return from ? take("formula", { formula: `slug(${/^[A-Za-z_][\w.]*$/.test(from) ? from : `[${from}]`})`, result: "string" }) : take("regex", { pattern: "[a-z]{4,8}-[a-z]{4,9}" });
  }],
  [/\b(product|item|artikel|produit|producto)( ?name)?$/, () => ({ type: "product_name" })],
  [/\b(full|display|real|contact|customer|person|owner|sender|recipient|patient|doctor|teacher|student|pupil|employee|manager)( ?name)?$|^(author|assignee|reviewer|creator|kunde|ansprechpartner)$/, () => ({ type: "full_name" })],
  [/^(name|bezeichnung)$/, (_, { table }) => ({ type: PEOPLE.test(table) ? "full_name" : THINGS.test(table) ? "product_name" : FIRMS.test(table) ? "company" : "lorem_words", options: PEOPLE.test(table) || THINGS.test(table) || FIRMS.test(table) ? NONE : { min: 1, max: 3 } })],
  [/\b(title|headline|subject|titel|betreff|titre|titulo|label|caption)$/, () => ({ type: "lorem_words", options: { min: 3, max: 7 } })],
  [/\b(description|summary|excerpt|bio|about|notes?|comments?|remarks?|message|reason|beschreibung|bemerkung|notiz)$/, () => ({ type: "lorem_sentence", options: { min: 1, max: 2 } })],
  [/\b(body|content|text|article|html|markdown|inhalt)$/, () => ({ type: "lorem_paragraph", options: { min: 1, max: 3 } })],
  [/\buu?id$|\bguid$/, () => ({ type: "uuid_v4" })],
];

/** The kinds of values that a field type makes, to see whether a guess by name can be right. */
const MAKES: Record<string, FactKind[]> = {
  integer: ["integer", "number"],
  decimal: ["number"],
  currency: ["number"],
  percentage: ["number"],
  latitude: ["number"],
  longitude: ["number"],
  date: ["date", "datetime"],
  uuid_v4: ["uuid", "string"],
  row_number: ["integer", "number"],
};
const fits = (type: string, kind: FactKind): boolean => kind === "unknown" || (MAKES[type] ?? ["string"]).includes(kind);

const round = (value: number, digits: number): number => Number(value.toFixed(Math.min(12, Math.max(0, digits))));

/** Numbers of a definition: the limits it names, or else what is usual. */
function numberFrom(fact: Fact): Guess {
  const why = fact.checked ? said("The definition sets the limits.") : said("Declared as {type}.", { type: fact.declared ?? "number" });
  // With nothing but a highest value, and that below zero, the others lie below it.
  const least = fact.low ?? (fact.high !== undefined && fact.high <= 0 ? round(fact.high - 100, 10) : 0);
  if (fact.kind === "integer") {
    const low = least;
    return { type: "integer", options: { min: Math.ceil(low), max: Math.floor(Math.max(low, Math.min(fact.high ?? Infinity, fact.checked && fact.high !== undefined ? fact.high : Math.max(1000, low + 1000)))) }, why };
  }
  const decimals = fact.decimals ?? 2;
  const low = least;
  return { type: "decimal", options: { min: low, max: Math.max(low, Math.min(fact.high ?? Infinity, fact.checked && fact.high !== undefined ? fact.high : Math.max(100, low + 100))), decimals: Math.min(10, decimals) }, why };
}

const PATTERNS: [RegExp, string, (values: string[]) => Options][] = [
  [/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, "uuid_v7", (v) => ({ uppercase: v[0] !== v[0].toLowerCase() })],
  [/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "uuid_v4", (v) => ({ uppercase: v[0] !== v[0].toLowerCase() })],
  [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "email", () => ({})],
  [/^https?:\/\/\S+\.(png|jpe?g|gif|webp|svg|avif)(\?\S*)?$/i, "url", () => ({ kind: "image" })],
  [/^https?:\/\/[^/\s]+\/?$/i, "url", () => ({ kind: "domain" })],
  [/^https?:\/\/\S+$/i, "url", () => ({ kind: "page" })],
  [/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/, "ipv4", () => ({})],
  [/^([0-9a-f]{1,4}:){7}[0-9a-f]{1,4}$|^([0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}$/i, "ipv6", () => ({})],
  [/^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i, "mac", (v) => ({ separator: v[0][2], uppercase: v[0] !== v[0].toLowerCase() })],
  [/^Mozilla\/5\.0 /, "user_agent", () => ({})],
  [/^#[0-9a-f]{6}$/i, "color", () => ({ format: "hex" })],
  [/^[\w .-]+\.(pdf|docx?|xlsx?|pptx?|csv|txt|zip|png|jpe?g|gif|svg|mp[34]|json|xml|html?)$/i, "file_name", () => ({})],
];

/** How dates are written, and what they look like in the sample. */
const DATES: [RegExp, string, "date" | "datetime"][] = [
  [/^\d{4}-\d\d-\d\d$/, "YYYY-MM-DD", "date"],
  [/^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d(\.\d+)?)?([+-]\d\d(:?\d\d)?)?$/, "YYYY-MM-DD HH:mm:ss", "datetime"],
  [/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?$/, ISO, "datetime"],
  [/^\d\d\.\d\d\.\d{4}$/, "DD.MM.YYYY", "date"],
  [/^\d\d\/\d\d\/\d{4}$/, "DD/MM/YYYY", "date"],
  [/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/, "MMM D, YYYY", "date"],
];

/** The day of a date in one of those forms, as YYYY-MM-DD. */
function dayOf(text: string, format: string): string {
  if (format.startsWith("YYYY")) return text.slice(0, 10);
  if (format === "MMM D, YYYY") return new Date(`${text} UTC`).toISOString().slice(0, 10);
  const [a, b, year] = text.split(/[./]/);
  return format === "MM/DD/YYYY" ? `${year}-${a}-${b}` : `${year}-${b}-${a}`;
}

const looksLike = (what: string): Said => said("All values look like this: {example}", { example: what.length > 40 ? `${what.slice(0, 38)}…` : what });

/** A list of values with their share. A value that ends like a weight, or holds a stroke, always gets one. */
const listOf = (counts: Map<string, number>): string => {
  const least = Math.min(...counts.values());
  const even = [...counts.values()].every((count) => count <= least * 1.5);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([value, count]) => (even && !value.includes("|") ? value : `${value} | ${even ? 1 : Math.max(1, Math.round((count / least) * 10) / 10)}`)).join("\n");
};

/** Letters and digits as a pattern: "QXB-4821" and "ARC-0077" give "[A-Z]{3}-\d{4}". Null when the values differ in their build. */
function patternOf(values: readonly string[]): string | null {
  const shape = (text: string): string => text.replace(/[A-Z]/g, "A").replace(/[a-z]/g, "a").replace(/\d/g, "0");
  const first = shape(values[0]);
  if (first.length > 24 || !/\d/.test(values[0]) || !values.every((value) => shape(value) === first)) return null;
  let out = "";
  for (let i = 0; i < first.length; ) {
    const sign = first[i];
    let count = 1;
    while (first[i + count] === sign) count++;
    // Letters that are the same everywhere are part of the code: "INV-" stays "INV-".
    const fixed = values.every((value) => value.slice(i, i + count) === values[0].slice(i, i + count));
    if (sign === "0" && !fixed) out += count > 1 ? `\\d{${count}}` : "\\d";
    else if ("Aa".includes(sign) && !fixed) out += `[${sign === "A" ? "A-Z" : "a-z"}]${count > 1 ? `{${count}}` : ""}`;
    else out += values[0].slice(i, i + count).replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
    i += count;
  }
  return out;
}

function numbersFrom(values: readonly number[], fact: Fact, named: Omit<Guess, "why"> | null): Guess {
  const whole = values.every(Number.isInteger);
  const low = values.reduce((a, b) => Math.min(a, b));
  const high = values.reduce((a, b) => Math.max(a, b));
  const step = values.length > 1 ? values[1] - values[0] : 0;
  if (whole && values.length > 2 && step !== 0 && values.every((value, i) => i === 0 || value - values[i - 1] === step)) {
    const why = said("The numbers go up in steps of {step}.", { step });
    return step === 1 ? { type: "row_number", options: { start: values[0] }, why } : { type: "auto_increment", options: { start: values[0], step }, why };
  }
  if (whole && /\bid$/.test(spoken(fact.name)) && new Set(values).size === values.length) return { type: "row_number", options: { start: low }, why: said("A number of its own in every row.") };
  // One number says nothing about a range.
  if (low === high && values.length < 5) {
    if (named && fits(named.type, whole ? "integer" : "number")) return { ...named, why: BY_NAME };
    const most = Math.max(10, Math.abs(low) * 2);
    return { ...(whole ? { type: "integer", options: { min: Math.min(0, low), max: most } } : { type: "decimal", options: { min: Math.min(0, low), max: Math.ceil(most) } }), why: said("The sample has only the number {low}.", { low }) };
  }
  const range = said("The numbers go from {low} to {high}.", { low, high });
  if (named && ["currency", "percentage", "latitude", "longitude"].includes(named.type) && !(whole && named.type === "currency")) {
    if (named.type === "percentage" && high <= 1 && !whole) return { type: "percentage", options: { min: round(low * 100, 2), max: round(high * 100, 2), format: "fraction" }, why: range };
    return { type: named.type, options: { ...named.options, min: named.type === "currency" ? Math.max(0, low) : low, max: high }, why: range };
  }
  if (whole) return { type: "integer", options: { min: low, max: high }, why: range };
  const decimals = Math.min(10, fact.decimals ?? values.reduce((most, value) => Math.max(most, /\.(\d+)$/.exec(String(value))?.[1].length ?? 0), 0));
  return { type: "decimal", options: { min: low, max: high, decimals }, why: range };
}

/** Judges by the values themselves. Null when they could be anything. */
function bySample(all: readonly Value[], fact: Fact, named: Omit<Guess, "why"> | null): Guess | null {
  const values = all.filter((value) => value !== null);
  if (!values.length) return null;
  if (values.every((value) => typeof value === "boolean")) return { type: "boolean", options: { probability: Math.round((values.filter(Boolean).length / values.length) * 100) }, why: said("Yes or no in every row.") };
  if (values.every((value) => typeof value === "number")) return numbersFrom(values as number[], fact, named);
  const texts = values.map(String);
  const [example] = texts;
  const every = (pattern: RegExp): boolean => texts.every((text) => pattern.test(text));

  // Numbers as text. A leading zero belongs to a code or a postcode, not to a number.
  if (every(/^-?(0|[1-9]\d{0,14})(\.\d+)?$/)) {
    if (named?.type === "postal_code" || named?.type === "phone") return { ...named, why: BY_NAME };
    return numbersFrom(texts.map(Number), fact, named);
  }
  if (every(/^-?\d{1,3}(\.\d{3})*,\d+$|^-?\d+,\d+$/)) return numbersFrom(texts.map((text) => Number(text.replaceAll(".", "").replace(",", "."))), fact, named);
  if (every(/^-?\d+([.,]\d+)?\s?%$/)) {
    const numbers = texts.map((text) => Number.parseFloat(text.replace(",", ".")));
    return { type: "percentage", options: { min: Math.min(...numbers), max: Math.max(...numbers), format: "sign" }, why: looksLike(example) };
  }
  if (every(/^[$€£]\s?-?[\d,]+(\.\d\d)?$/)) {
    const numbers = texts.map((text) => Number(text.replace(/[^\d.-]/g, "")));
    return { type: "currency", options: { min: Math.min(...numbers), max: Math.max(...numbers), currency: example[0] === "€" ? "EUR" : example[0] === "£" ? "GBP" : "USD", format: "symbol" }, why: looksLike(example) };
  }
  for (const [pattern, type, options] of PATTERNS) if (every(pattern)) return { type, options: options(texts), why: looksLike(example) };
  for (const [pattern, wanted, type] of DATES) {
    if (!every(pattern)) continue;
    // 03/09/2026 can be read both ways. A day after the twelfth decides it.
    const format = wanted === "DD/MM/YYYY" && texts.some((text) => Number(text.slice(3, 5)) > 12) ? "MM/DD/YYYY" : wanted;
    const days = texts.map((text) => dayOf(text, format)).sort();
    if (days.some((day) => Number.isNaN(Date.parse(day)))) continue;
    const from = days[0];
    const to = days[days.length - 1];
    return { type, options: type === "date" ? { from, to, format } : { from: `${from}T00:00`, to: `${to}T23:59`, format }, why: said("Dates from {from} to {to}.", { from, to }) };
  }
  if (every(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)) return { type: "time", options: { format: example.length > 5 ? "HH:mm:ss" : "HH:mm" }, why: looksLike(example) };
  const yes = [/^(true|false)$/i, /^(yes|no)$/i, /^(y|n)$/i].findIndex(every);
  if (yes >= 0) return { type: "boolean", options: { probability: Math.round((texts.filter((text) => /^(true|yes|y)$/i.test(text)).length / texts.length) * 100), format: ["boolean", "yesno", "yn"][yes] }, why: said("Yes or no in every row.") };

  const counts = new Map<string, number>();
  for (const text of texts) counts.set(text, (counts.get(text) ?? 0) + 1);
  // INV-00041, INV-00042, …
  const numbered = texts.map((text) => /^(.*?)(\d+)$/.exec(text));
  const start = numbered[0];
  if (texts.length > 2 && start && counts.size === texts.length) {
    const step = Number(numbered[1]?.[2]) - Number(start[2]);
    if (step > 0 && numbered.every((m, i) => m && m[1] === start[1] && Number(m[2]) === Number(start[2]) + i * step)) return { type: "auto_increment", options: { prefix: start[1], start: Number(start[2]), step, pad: start[2].startsWith("0") ? start[2].length : 0 }, why: said("The numbers go up in steps of {step}.", { step }) };
  }
  const few = counts.size <= 12 && texts.length >= Math.max(4, counts.size * 2) && texts.every((text) => text.length <= 60 && !text.includes("\n"));
  const personal = named && ["first_name", "last_name", "full_name", "email", "city", "phone"].includes(named.type) && counts.size > 5;
  if (few && !personal) return { type: "custom_list", options: { values: listOf(counts) }, why: counts.size === 1 ? said("The same value in every row.") : said("Only {count} different values.", { count: counts.size }) };
  // Two or three words with capitals are people, when the name of the column leaves it open.
  const people = texts.filter((text) => /^\p{Lu}[\p{L}'’-]+(\s\p{Lu}\.?)?\s\p{Lu}[\p{L}'’-]+$/u.test(text));
  const personLike = texts.length > 2 && people.length >= texts.length * 0.7;
  const pattern = texts.length > 1 ? patternOf(texts) : null;
  const vague = named !== null && ((named.type === "lorem_words" && personLike) || (named.type === "regex" && pattern !== null));
  if (named && fits(named.type, "string") && !vague) return { ...named, why: BY_NAME };
  if (every(/^[0-9a-f]+$/i) && example.length >= 8 && texts.every((text) => text.length === example.length) && texts.some((text) => /[a-f]/i.test(text))) return { type: "hex", options: { length: Math.min(128, example.length), uppercase: example !== example.toLowerCase() }, why: looksLike(example) };
  if (pattern) return { type: "regex", options: { pattern }, why: looksLike(example) };
  if (personLike) return { type: "full_name", why: looksLike(people[0]) };
  const words = texts.reduce((sum, text) => sum + text.split(/\s+/).length, 0) / texts.length;
  if (texts.some((text) => text.includes("\n")) || words > 40) return { type: "lorem_paragraph", options: { min: 1, max: 3 }, why: words > 40 ? said("Long texts, about {count} words each.", { count: Math.round(words) }) : said("Some of the texts have line breaks.") };
  if (words > 8) return { type: "lorem_sentence", options: { min: 1, max: Math.max(1, Math.round(words / 10)) }, why: said("Texts of about {count} words.", { count: Math.round(words) }) };
  return { type: "lorem_words", options: { min: 1, max: Math.max(1, Math.round(words * 1.5)) }, why: said("Short texts, all different.") };
}

/** A date with its time in JSON is written with a T and a time zone. */
const clockOf = (fact: Fact): Options => (/^date-time\b/.test(fact.declared ?? "") ? { format: ISO } : {});

function byKind(fact: Fact): Guess {
  const why = said("Declared as {type}.", { type: fact.declared ?? fact.kind });
  switch (fact.kind) {
    case "integer":
    case "number":
      return numberFrom(fact);
    case "boolean":
      return { type: "boolean", why };
    case "date":
      return { type: "date", why };
    case "datetime":
      return { type: "datetime", options: clockOf(fact), why };
    case "time":
      return { type: "time", why };
    case "uuid":
      return { type: "uuid_v4", why };
    case "ip":
      return { type: "ipv4", why };
    case "mac":
      return { type: "mac", why };
    case "hex":
      return { type: "hex", options: { length: Math.min(64, (fact.length ?? 16) * 2) }, why };
    case "json":
      return { type: "template", options: { template: "{}" }, why: said("{type} holds more than one value, so this is an empty one.", { type: fact.declared ?? "JSON" }) };
    default:
      return { type: "lorem_words", why: fact.declared ? why : said("Nothing says what belongs here.") };
  }
}

function guess(fact: Fact, about: About): Guess {
  if (fact.references?.column) {
    const { table, column } = fact.references;
    return { type: "foreign_key", options: { table, field: column, distribution: fact.unique ? "one" : "uniform" }, why: said("Refers to {column} in {table}.", { table, column }) };
  }
  const words = spoken(fact.name);
  // "shipping city" is a city: the end of the name counts, and before that the whole of it.
  const rule = NAMES.find(([pattern]) => pattern.test(words));
  const named = rule?.[1](fact, about) ?? null;
  if (fact.choices?.length) {
    const numeric = fact.kind === "number";
    // A list of nothing but digits becomes numbers. Texts that look like numbers stay texts this way.
    if (fact.kind === "string" && fact.choices.every((choice) => /^-?[\d.]+$/.test(choice))) return { type: "regex", options: { pattern: `(${fact.choices.map((choice) => choice.replace(/\./g, "\\.")).join("|")})` }, why: said("Only these values are allowed.") };
    return { type: "custom_list", options: { values: fact.choices.map((choice) => (choice.includes("|") ? `${choice} | 1` : choice)).join("\n") }, why: said(numeric ? "Only these numbers are allowed." : "Only these values are allowed.") };
  }
  const sampled = fact.values && bySample(fact.values, fact, named);
  if (sampled) return sampled;
  if (fact.field) return { type: fact.field, why: said("Declared as {type}.", { type: fact.declared ?? fact.field }) };

  if (/^(id|pk|uid|no|nr|number|lfd nr|row|rowid)$/.test(words) || (fact.primary && /\bid$/.test(words)) || fact.counts) {
    if (fact.kind === "integer" || fact.kind === "number") return { type: "row_number", why: fact.primary ? said("The primary key.") : fact.counts ? said("The database counts it up.") : BY_NAME };
    if ((/^(id|uid)$/.test(words) || fact.primary) && ["string", "uuid", "unknown"].includes(fact.kind)) {
      if (fact.kind === "unknown") return { type: "row_number", why: fact.primary ? said("The primary key.") : BY_NAME };
      if (fact.length !== undefined && fact.length < 32) return { type: "auto_increment", options: { start: 1, prefix: `${(about.table[0] ?? "a").toUpperCase()}-`, pad: Math.max(1, Math.min(6, fact.length - 2)) }, why: said("The primary key.") };
      return { type: "uuid_v4", why: fact.primary ? said("The primary key.") : BY_NAME };
    }
  }
  if (fact.kind === "boolean") return { type: "boolean", options: { probability: /\b(active|enabled|verified|confirmed|visible|available|public)\b/.test(words) ? 85 : /\b(deleted|archived|blocked|banned|hidden|draft|spam)\b/.test(words) ? 10 : 50 }, why: said("Declared as {type}.", { type: fact.declared ?? "boolean" }) };
  if (named && fits(named.type, fact.kind)) {
    const options = { ...named.options };
    // The definition knows better how large a number may get.
    if (["integer", "decimal", "currency", "percentage"].includes(named.type)) {
      if (fact.low !== undefined) options.min = named.type === "currency" ? Math.max(0, fact.low) : fact.low;
      if (fact.high !== undefined) options.max = fact.checked ? fact.high : Math.min(Number(options.max ?? (named.type === "currency" ? 500 : 100)), fact.high);
      if (Number(options.max) < Number(options.min)) options.max = fact.high ?? Number(options.min) + 100;
      // Rounded to its places, 99.9999 would be 100.
      const places = 10 ** Number(defaultOptions(named.type).decimals ?? (named.type === "integer" ? 0 : 2));
      if (options.max !== undefined) options.max = Math.floor(Number(options.max) * places + 1e-6) / places;
    }
    if (named.type === "date" && fact.kind === "datetime") return { type: "datetime", options: { from: `${options.from ?? "2024-01-01"}T00:00`, to: `${options.to ?? "2026-12-31"}T23:59`, ...clockOf(fact) }, why: BY_NAME };
    return { type: named.type, options, why: fact.checked ? said("The name says so, and the definition sets the limits.") : BY_NAME };
  }
  // Names of dates, for columns that say nothing but "text".
  if (fact.kind === "string" || fact.kind === "unknown") {
    if (/\b(created|updated|modified|deleted|published|registered|logged in|expires?|started|ended|finished|scheduled|sent|received|ordered|shipped|paid) at$|\b(timestamp|datetime|zeitstempel)$|\blast (login|seen|visit)$/.test(words)) return { type: "datetime", options: { format: ISO }, why: BY_NAME };
    if (/\b(date|datum|fecha|day|due|deadline)$|\b(created|updated|published|hired|added|due|valid|started|ended) on$/.test(words)) return { type: "date", why: BY_NAME };
    if (/^(is|has|can|was|should) /.test(words)) return fact.kind === "unknown" ? { type: "boolean", why: BY_NAME } : { type: "custom_list", options: { values: (fact.length ?? 99) < 3 ? "Y\nN" : "yes\nno" }, why: BY_NAME };
    if (/\btime$/.test(words)) return { type: "time", why: BY_NAME };
  }
  if ((fact.kind === "integer" || fact.kind === "unknown") && /\b(count|views|clicks|visits|likes|orders|points|score|number|total)$/.test(words)) return { type: "integer", options: { min: Math.max(0, fact.low ?? 0), max: Math.min(fact.high ?? Infinity, 10000) }, why: BY_NAME };
  return byKind(fact);
}

/** Tables by the names people give to the key that points to them: "customer_id" means "customers". */
function tableFor(words: string, tables: readonly FactTable[]): FactTable | undefined {
  const plain = (name: string): string => spoken(name).replace(/\b(\w+?)(ies|es|s)\b/g, (_, stem: string, end: string) => (end === "ies" ? `${stem}y` : stem)).replace(/e$/, "");
  const wanted = plain(words);
  return tables.find((table) => plain(table.name) === wanted) ?? tables.find((table) => plain(table.name).endsWith(` ${wanted}`));
}

/** The column that a key to this table points to. */
const keyOf = (table: FactTable): Fact | undefined => table.facts.find((fact) => fact.primary) ?? table.facts.find((fact) => /^(id|uid|uuid)$/.test(spoken(fact.name))) ?? table.facts.find((fact) => fact.unique);

/** Finds what a key points to when the text does not say it, or names only the table. */
export function connect(tables: readonly FactTable[]): FactTable[] {
  return tables.map((table) => ({
    ...table,
    facts: table.facts.map((fact): Fact => {
      if (fact.references) {
        const { references } = fact;
        const target = tables.find((other) => other.name.toLowerCase() === references.table.toLowerCase());
        const column = target && (target.facts.find((other) => other.name.toLowerCase() === references.column.toLowerCase()) ?? (references.column ? undefined : keyOf(target)));
        // A key to a table that is not in the text stays a value of its kind.
        return column && column !== fact ? { ...fact, references: { table: target.name, column: column.name } } : { ...fact, references: undefined };
      }
      const words = spoken(fact.name);
      const m = /^(.+?) ?(id|uuid|fk|key)$/.exec(words);
      if (!m || fact.primary) return fact;
      const target = tableFor(m[1], tables);
      const column = target && target !== table ? keyOf(target) : undefined;
      return target && column ? { ...fact, references: { table: target.name, column: column.name } } : fact;
    }),
  }));
}

/** Two tables that wait for each other's keys can never be filled. The key that closes the circle becomes a plain value. */
export function untangle(tables: readonly FactTable[]): { tables: FactTable[]; notes: Said[] } {
  const out = tables.map((table) => ({ ...table, facts: [...table.facts] }));
  const notes: Said[] = [];
  const done = new Set<FactTable>();
  const visit = (table: FactTable, path: readonly FactTable[]) => {
    if (done.has(table)) return;
    table.facts.forEach((fact, i) => {
      const parent = fact.references && out.find((other) => other.name === fact.references?.table);
      if (!parent || parent === table) return;
      if (path.includes(parent)) {
        table.facts[i] = { ...fact, references: undefined };
        notes.push({ text: "{table} and {parent} point at each other. {column} holds plain values, so that one of them can come first.", values: { table: table.name, parent: parent.name, column: fact.name } });
      } else visit(parent, [...path, table]);
    });
    done.add(table);
  };
  for (const table of out) visit(table, [table]);
  return { tables: out, notes };
}

export function guessColumns(table: FactTable): ReadColumn[] {
  const about = { table: spoken(table.name), facts: table.facts };
  return table.facts.map((fact) => {
    const first = guess(fact, about);
    // The values of a key come from another table, and a list holds what is allowed.
    const { choice, loose } = first.type === "foreign_key" || fact.choices ? { choice: first, loose: false } : obey(fact, first, byKind(fact));
    const { type, options = {} } = choice;
    const why = choice === first ? first.why : said(fact.kind === "string" && !fact.rules ? "Short enough for {type}." : "Declared as {type}.", { type: fact.declared ?? type });
    const values = fact.values ?? [];
    const gone = values.length ? Math.round((values.filter((value) => value === null).length / values.length) * 100) : 0;
    const blank = values.length ? Math.min(99, gone) : gapsIn(fact) && !["row_number", "foreign_key"].includes(type) ? 10 : 0;
    return { name: fact.name, type, options, blank, why, ...(loose ? { loose } : {}) };
  });
}
