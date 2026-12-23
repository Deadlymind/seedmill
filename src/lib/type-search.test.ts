import { describe, expect, it } from "vitest";
import { FIELD_TYPES } from "./seedmill/fields";
import { searchTypes } from "./type-search";

const first = (query: string): string | undefined => searchTypes(query)[0]?.id;

describe("the search for a kind of field", () => {
  it("shows all of them for nothing", () => {
    expect(searchTypes("  ")).toHaveLength(FIELD_TYPES.length);
  });
  it("finds every kind by its own name, before all others", () => {
    for (const { id, label } of FIELD_TYPES) expect(first(label), label).toBe(id);
  });
  it("knows other words for the same thing", () => {
    const cases: [query: string, id: string][] = [
      ["zip", "postal_code"],
      ["timestamp", "datetime"],
      ["enum", "custom_list"],
      ["guid", "uuid_v4"],
      ["salary", "currency"],
      ["colour", "color"],
      ["birthday", "date"],
      ["job_title", "job_title"],
      ["E-MAIL", "email"],
    ];
    for (const [query, id] of cases) expect(searchTypes(query).map((one) => one.id), query).toContain(id);
  });
  it("is not stopped by small words, or by a word that nothing has", () => {
    expect(first("date of birth")).toBe("date");
    expect(first("the price")).toBe("currency");
    expect(searchTypes("customer id").length).toBeGreaterThan(0);
    expect(searchTypes("qqqq")).toEqual([]);
  });
});
