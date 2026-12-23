import { type Fact, type FactKind, type FactTable, ReadError, type Said } from "./facts";

/** Reads a JSON Schema, alone or among the components of an OpenAPI description. What describes an object with properties is a table. */

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

const TYPES = ["string", "integer", "number", "boolean", "object", "array", "null"];
const typesOf = (one: Json): string[] => (Array.isArray(one.type) ? one.type : [one.type]).filter((type): type is string => typeof type === "string");

/** One property is described, not given: a sample has values in its place. */
const describes = (one: unknown): boolean =>
  typeof one === "boolean" || (isObject(one) && (one.type === undefined ? Object.keys(one).length === 0 || typeof one.$ref === "string" || "const" in one || [one.enum, one.anyOf, one.oneOf, one.allOf].some(Array.isArray) || describesObject(one) : typesOf(one).length > 0 && typesOf(one).every((type) => TYPES.includes(type))));
const describesObject = (one: unknown): one is Json => isObject(one) && isObject(one.properties) && (one.type === undefined || typesOf(one).includes("object")) && Object.values(one.properties).every(describes);

/** Where a schema keeps the parts it refers to. */
const partsOf = (root: Json): Json[] => [root.$defs, root.definitions, isObject(root.components) ? root.components.schemas : null].filter(isObject);

export function isJsonSchema(json: unknown): json is Json {
  if (!isObject(json)) return false;
  // A text that says what it is may hold types of its own, such as "file" in Swagger.
  const says = typeof json.$schema === "string" || typeof json.openapi === "string" || typeof json.swagger === "string";
  const fits = (one: unknown): boolean => (describesObject(one) && Object.values(one.properties as Json).some((part) => isObject(part) && Object.keys(part).length > 0)) || (says && isObject(one) && isObject(one.properties));
  if (fits(json) || (typesOf(json).includes("array") && fits(json.items))) return true;
  return partsOf(json).some((parts) => Object.values(parts).some((part) => fits(part) || (isObject(part) && listOf(part.allOf).some(fits))));
}

/** Kinds of text that have a packet of their own. */
const FIELDS: Record<string, string> = { email: "email", "idn-email": "email", uri: "url", url: "url", "uri-reference": "url", iri: "url", ipv6: "ipv6" };
const KINDS: Record<string, FactKind> = { date: "date", "date-time": "datetime", uuid: "uuid", ipv4: "ip", mac: "mac", byte: "hex", binary: "hex" };
/** Kinds of text that a pattern describes. */
const PATTERNS: Record<string, string> = { hostname: "^[a-z]{4,9}\\.example\\.(com|net|org)$", "idn-hostname": "^[a-z]{4,9}\\.example\\.(com|net|org)$", duration: "^PT([1-9]|[1-5][0-9])M$", time: "^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]Z$" };
/** They say how a value is shown or stored, not what it looks like. */
const NO_RULE = ["", "password", "int32", "int64", "float", "double", "char", "string", "text", "textarea"];

const numberOf = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** What a value has to keep beyond its kind, or nothing. */
function rulesOf(one: Json, type: string, format: string): Fact["rules"] {
  const step = numberOf(one.multipleOf);
  const shortest = numberOf(one.minLength);
  const rules: Fact["rules"] =
    type === "string"
      ? { pattern: textOf(one.pattern) || PATTERNS[format], shortest: shortest !== undefined && shortest > 1 ? shortest : undefined, unknown: ![FIELDS, KINDS, PATTERNS].some((known) => Object.hasOwn(known, format)) && !NO_RULE.includes(format) }
      : { step: step !== undefined && step > 0 ? step : undefined };
  return Object.values(rules).some(Boolean) ? rules : undefined;
}

/** The limits of a number. In older schemas "exclusiveMinimum" is true or false, in newer ones it is the limit itself. */
function limitsOf(one: Json, whole: boolean): Pick<Fact, "low" | "high" | "checked" | "decimals"> {
  const step = typeof one.multipleOf === "number" && one.multipleOf > 0 ? one.multipleOf : undefined;
  const decimals = whole ? undefined : step !== undefined ? Math.min(10, (/\.(\d+)$/.exec(String(step))?.[1] ?? "").length) : undefined;
  const next = whole ? 1 : 10 ** -(decimals ?? 2);
  const limit = (edge: unknown, beyond: unknown, sign: 1 | -1): number | undefined => {
    const open = typeof beyond === "number" ? beyond : beyond === true && typeof edge === "number" ? edge : undefined;
    const all = [typeof edge === "number" ? edge : undefined, open === undefined ? undefined : Number((open + sign * next).toPrecision(15))].filter((n) => n !== undefined);
    return all.length ? (sign > 0 ? Math.max(...all) : Math.min(...all)) : undefined;
  };
  const low = limit(one.minimum, one.exclusiveMinimum, 1);
  const high = limit(one.maximum, one.exclusiveMaximum, -1);
  return { low, high, decimals, ...(low !== undefined || high !== undefined ? { checked: true } : {}) };
}

export function readJsonSchema(root: Json, name: string): { tables: FactTable[]; notes: Said[] } {
  const left = new Set<string>();
  // Columns whose key may be missing, and columns that must be there but may be null: one file cannot do without the key and with it.
  let absent = false;
  const nullable: Fact[] = [];
  // Parts that refer to each other many times over would keep this going for ever.
  let steps = 0;

  /** What a reference such as "#/$defs/Address" leads to, inside of this text. */
  const lookUp = (ref: string): { name: string; one: Json } | null => {
    if (!ref.startsWith("#")) return null;
    let path: string[];
    try {
      path = ref.slice(1).split("/").filter(Boolean).map((part) => decodeURIComponent(part).replace(/~1/g, "/").replace(/~0/g, "~"));
    } catch {
      return null;
    }
    const one = path.reduce<unknown>((at, part) => (isObject(at) ? at[part] : undefined), root);
    return isObject(one) ? { name: path.at(-1) ?? name, one } : null;
  };

  /** With everything in it that it takes from others: references to simple parts, and "allOf". */
  const whole = (one: Json, depth = 0): Json => {
    if (depth > 8 || ++steps > 100_000) return one;
    const { $ref: ref, allOf, ...own } = one;
    const others = [typeof ref === "string" ? lookUp(ref)?.one : undefined, ...listOf(allOf)].filter(isObject).map((other) => whole(other, depth + 1));
    return [...others, own].reduce<Json>((all, other) => ({
      ...all,
      ...other,
      ...(isObject(all.properties) || isObject(other.properties) ? { properties: { ...(isObject(all.properties) ? all.properties : {}), ...(isObject(other.properties) ? other.properties : {}) } } : {}),
      ...(all.required !== undefined || other.required !== undefined ? { required: [...listOf(all.required), ...listOf(other.required)] } : {}),
    }), {});
  };

  /** The part that a property leads to, when that part is a table of its own. */
  const tableOf = (one: Json): string | null => {
    const refs = [one, ...listOf(one.allOf), ...listOf(one.anyOf), ...listOf(one.oneOf)].filter(isObject).map((other) => textOf(other.$ref)).filter(Boolean);
    const part = refs.length === 1 ? lookUp(refs[0]) : null;
    return part && isObject(whole(part.one).properties) ? part.name : null;
  };

  const readProperty = (path: string, raw: unknown, optional: boolean, depth: number): Fact[] => {
    const one = isObject(raw) ? raw : {};
    const parent = tableOf(one);
    if (parent !== null) {
      // A whole row inside a row: in a table that is a key to the other one.
      const last = path.split(".").at(-1) ?? path;
      return [{ name: /id$/i.test(last) ? path : `${path}${/_/.test(path) ? "_id" : "Id"}`, kind: "unknown", nullable: optional, references: { table: parent, column: "" } }];
    }
    const all = whole(one);
    const choices = [...listOf(all.anyOf), ...listOf(all.oneOf)].filter(isObject).map((other) => whole(other));
    const some = choices.find((other) => !typesOf(other).includes("null"));
    const full: Json = some ? { ...all, ...some } : all;
    const types = [...typesOf(all), ...choices.flatMap(typesOf)];
    const values = "const" in full ? [full.const] : listOf(full.enum);
    const none = types.includes("null") || all.nullable === true || values.includes(null);
    const allowed = values.filter((value) => typeof value === "string" || typeof value === "number").map(String);
    const type = typesOf(full).find((other) => other !== "null") ?? (allowed.length ? (values.every((value) => typeof value !== "string") ? "number" : "string") : isObject(full.properties) ? "object" : full.items !== undefined ? "array" : "");
    if (type === "array") {
      left.add(path);
      return [];
    }
    // An object inside of the row is always there. Half of one, without a key that it needs, would break the schema.
    if (type === "object" && isObject(full.properties) && depth < 4) {
      const inner = readObject(full, `${path}.`, depth + 1);
      // With every key blank in the same row it would be gone after all, so the first one never is.
      if (inner.length && inner.every((fact) => fact.gaps)) inner[0].gaps = false;
      return inner;
    }
    const format = textOf(full.format).toLowerCase();
    const length = type === "string" ? numberOf(full.maxLength) : undefined;
    const rules = rulesOf(full, type, format);
    const said = [`${(type === "string" && format) || type || "any"}${none ? " | null" : ""}`, rules?.shortest ? `minLength ${rules.shortest}` : "", length === undefined ? "" : `maxLength ${length}`, rules?.step ? `multipleOf ${rules.step}` : "", type === "string" && textOf(full.pattern) ? `pattern ${textOf(full.pattern)}` : ""];
    const base = { name: path, nullable: optional || none, gaps: optional || none, declared: said.filter(Boolean).join(", "), rules };
    const only = (fact: Fact): Fact[] => {
      if (none && !optional) nullable.push(fact);
      return [fact];
    };
    if (optional && !none) absent = true;
    if (allowed.length) return only({ ...base, kind: type === "string" ? "string" : "number", choices: allowed });
    // One of true and false, written as a list.
    if (values.some((value) => typeof value === "boolean")) return only({ ...base, kind: "boolean", declared: values.join(", "), rules: values.filter((value) => typeof value === "boolean").length === 1 ? { unknown: true } : undefined });
    switch (type) {
      case "integer":
      case "number":
        return only({ ...base, kind: type, ...limitsOf(full, type === "integer") });
      case "boolean":
        return only({ ...base, kind: "boolean" });
      case "string":
        return only({ ...base, kind: KINDS[format] ?? "string", field: FIELDS[format], length });
      case "object":
        // A cell holds a text, and "{}" as a text is no object.
        return only({ ...base, kind: "json", rules: { unknown: true } });
      default:
        return only({ ...base, kind: "unknown" });
    }
  };

  const readObject = (one: Json, before: string, depth: number): Fact[] => {
    const needed = Array.isArray(one.required) ? one.required : null;
    return Object.entries(isObject(one.properties) ? one.properties : {}).flatMap(([key, value]) => readProperty(before + key, value, needed !== null && !needed.includes(key), depth));
  };

  const main = typesOf(root).includes("array") && isObject(root.items) ? root.items : root;
  const mainName = textOf(root.title) || textOf(main.title) || (/([^/]+?)(?:\.schema)?(?:\.json)?$/.exec(textOf(root.$id).replace(/[#?].*$/, ""))?.[1] ?? "") || name;
  const found = new Map<string, Json>();
  // The text itself comes first, unless it only names one of its parts.
  if (textOf(main.$ref)) {
    const part = lookUp(textOf(main.$ref));
    if (part) found.set(part.name, part.one);
  } else if (isObject(whole(main).properties)) found.set(mainName.trim().replace(/\s+/g, "_"), main);
  for (const parts of partsOf(root)) for (const [key, part] of Object.entries(parts)) if (isObject(part) && isObject(whole(part).properties) && !found.has(key)) found.set(key, part);

  const tables = [...found].map(([key, part]) => ({ name: key, facts: readObject(whole(part), "", 0), sampled: 0 })).filter((table) => table.facts.length);
  if (!tables.length) throw new ReadError("There is no table with columns in this text.");
  const notes: Said[] = left.size ? [{ text: "Lists have no place in a table. Left out: {names}.", values: { names: [...left].join(", ") } }] : [];
  if (absent) for (const fact of nullable) fact.gaps = false;
  if (absent) notes.push({ text: "Values that may be missing are blank in some rows. For a JSON file that fits this schema, tick “Leave blanks out” under File." });
  return { tables, notes };
}
