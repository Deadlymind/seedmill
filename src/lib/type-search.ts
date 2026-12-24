// Finds a kind of field by the words that people have for it.
import { t } from "../i18n";
import { FIELD_TYPES, type FieldTypeDef, GROUPS } from "./seedmill/fields";

/** Other words people look for. */
const ALSO: Record<string, string> = {
  row_number: "id serial primary key counter",
  auto_increment: "id serial sequence number invoice order",
  uuid_v4: "guid id",
  uuid_v7: "guid id ulid",
  foreign_key: "relation link reference parent join",
  full_name: "person customer",
  username: "login handle nickname",
  phone: "mobile telephone",
  company: "business employer organisation",
  job_title: "role position profession",
  street_address: "road house",
  city: "town place",
  region: "county province",
  postal_code: "zip postcode",
  latitude: "gps coordinate geo",
  longitude: "gps coordinate geo",
  date: "birthday day",
  datetime: "timestamp created updated",
  time: "clock hour",
  boolean: "true false flag yes no bit",
  integer: "number whole count quantity age",
  decimal: "number float double",
  currency: "money price amount cost salary",
  percentage: "rate share",
  custom_list: "enum status category choice options",
  regex: "pattern code sku",
  url: "link website address",
  ipv4: "ip address network",
  ipv6: "ip address network",
  mac: "hardware network address",
  user_agent: "browser",
  hex: "hash token secret",
  file_name: "path document",
  product_name: "article item",
  lorem_words: "text title tags",
  lorem_sentence: "text comment note",
  lorem_paragraph: "text description bio body",
  color: "colour hex",
  template: "concatenate combine join",
  formula: "computed calculate expression",
  lookup: "linked value copy join price",
};

const plain = (text: string): string => text.toLowerCase().normalize("NFD").replace(/[\p{M}\u00ad]/gu, "");

/** Words that say nothing about a kind of field, as in "date of birth". */
const SMALL = new Set(["a", "an", "and", "as", "for", "in", "of", "or", "the", "to", "with"]);

/**
 * The kinds of fields that fit what somebody looks for, the best ones first. All words have to fit. If that is too
 * much to ask, as for "customer id", those come that fit at least one of them.
 */
export function searchTypes(query: string): readonly FieldTypeDef[] {
  const all = plain(query).split(/[\s_-]+/).filter(Boolean);
  if (!all.length) return FIELD_TYPES;
  const telling = all.filter((word) => !SMALL.has(word));
  const words = telling.length ? telling : all;
  const found = scored(words, true);
  return (found.length || words.length < 2 ? found : scored(words, false)).sort((a, b) => b.score - a.score).map((one) => one.type);
}

function scored(words: readonly string[], every: boolean): { type: FieldTypeDef; score: number }[] {
  return FIELD_TYPES.flatMap((type) => {
    const names = [plain(t(type.label)), plain(type.label), type.id.replace(/_/g, " ")];
    const others = plain([type.suggestedName, ALSO[type.id] ?? "", t(GROUPS.find((group) => group.id === type.group)?.label ?? ""), type.example].join(" "));
    let score = 0;
    for (const word of words) {
      const best = Math.max(...names.map((name) => (name.startsWith(word) ? 4 : name.split(" ").some((part) => part.startsWith(word)) ? 3 : name.includes(word) ? 2 : 0)), others.split(" ").some((part) => part.startsWith(word)) ? 1.5 : others.includes(word) ? 1 : 0);
      if (!best && every) return [];
      score += best;
    }
    return score ? [{ type, score }] : [];
  });
}
