import { describe, expect, it } from "vitest";
import { compileSchema } from "./seedmill/compile";
import { DEFAULT_EXPORT_OPTIONS } from "./seedmill/formats/options";
import { entryText, joinSaved, packWork, readSaved, readWork, type SavedSchema, schemaText } from "./work";

/** What the version before the two designs wrote down, letter by letter. */
const OLD =
  '{"schema":{"version":1,"seed":"old seed","locale":"de-DE","tables":[{"name":"kunden","rows":3,"fields":[{"name":"id","type":"row_number","options":{"start":1,"step":1}},{"name":"name","type":"full_name","options":{"style":"first_last","person":"A"}}]},{"name":"bestellungen","rows":4,"fields":[{"name":"kunden_id","type":"foreign_key","blank":25,"options":{"table":"kunden","field":"id","distribution":"skewed"}}]}]},"activeTable":1,"exportOptions":{"format":"sql","allTables":true,"csv":{"delimiter":";","header":true,"quoting":"minimal","lineEnding":"crlf","bom":true,"nullText":"NULL"},"json":{"layout":"ndjson","pretty":false,"nested":true,"omitNull":false},"sql":{"dialect":"mysql","createTable":true,"dropTable":true,"batch":50,"transaction":false},"xml":{"root":"","row":"row","declaration":true,"indent":true}}}';

describe("the work in the generator", () => {
  it("opens as the old version has written it", () => {
    const work = readWork(JSON.parse(OLD));
    expect(work?.activeTable).toBe(1);
    expect(work?.schema.seed).toBe("old seed");
    expect(work?.schema.tables.map((table) => [table.name, table.rows, table.fields.map((field) => field.blank)])).toEqual([["kunden", 3, [0, 0]], ["bestellungen", 4, [25]]]);
    expect(work?.exportOptions).toMatchObject({ format: "sql", allTables: true, csv: { delimiter: ";", lineEnding: "crlf", bom: true, nullText: "NULL" }, json: { layout: "ndjson", nested: true }, sql: { dialect: "mysql", dropTable: true, batch: 50, transaction: false } });
    // What is new since then has its usual settings.
    expect(work?.exportOptions.parquet).toEqual(DEFAULT_EXPORT_OPTIONS.parquet);
    expect(compileSchema(work!.schema).ok).toBe(true);
  });

  it("is the same after it was written down and read back", () => {
    const work = readWork(JSON.parse(OLD))!;
    const again = readWork(JSON.parse(JSON.stringify(packWork(work))))!;
    expect(schemaText(again.schema)).toBe(schemaText(work.schema));
    expect(again.exportOptions).toEqual(work.exportOptions);
    // The ids are of this visit only.
    expect(schemaText(work.schema)).not.toContain(work.schema.tables[0].id);
  });

  it("is nothing when there is no schema in it", () => {
    for (const wrong of [null, "text", 5, [], {}, { schema: null }, { schema: { tables: [] } }, { schema: "x" }]) expect(readWork(wrong)).toBeNull();
    const far = { ...JSON.parse(OLD), activeTable: 99, exportOptions: "?" };
    expect(readWork(far)?.activeTable).toBe(1);
    expect(readWork({ ...far, activeTable: -3 })?.activeTable).toBe(0);
    expect(readWork({ ...far, activeTable: 0.5 })?.activeTable).toBe(0);
    expect(readWork(far)?.exportOptions).toEqual(DEFAULT_EXPORT_OPTIONS);
  });
});

describe("saved schemas", () => {
  const markOf = (text: string) => `<${text}>`;
  const entry = (id: string, savedAt: number, seed = "s", name = id): SavedSchema => ({ id, name, savedAt, schema: { seed, tables: [] } });
  const brief = (list: SavedSchema[]) => list.map((one) => `${one.name} ${(one.schema as { seed: string }).seed}`);

  it("skips entries that cannot be opened", () => {
    expect(readSaved([entry("a", 1), null, 4, { id: "b" }, { ...entry("c", 1), schema: null }, { ...entry("d", 1), savedAt: "1" }])).toHaveLength(1);
    expect(readSaved({ a: 1 })).toEqual([]);
  });

  it("puts what comes from the classic design among the own ones, the newest first", () => {
    const list = joinSaved([entry("mine", 5)], [entry("there", 9), entry("older", 2)], markOf);
    expect(brief(list)).toEqual(["there s", "mine s", "older s"]);
    expect(list[0].from).toBe(markOf(entryText(entry("there", 9))));
    expect(list[1].from).toBeUndefined();
  });

  it("follows a change there as long as nobody has touched it here", () => {
    const first = joinSaved([], [entry("a", 1, "one")], markOf);
    expect(brief(joinSaved(first, [entry("a", 2, "two")], markOf))).toEqual(["a two"]);
    // Changed here in between: both versions stay, under two ids.
    const mine = [{ ...first[0], schema: { seed: "mine", tables: [] }, savedAt: 3 }];
    const both = joinSaved(mine, [entry("a", 4, "two")], markOf);
    expect(brief(both)).toEqual(["a two", "a mine"]);
    expect(new Set(both.map((one) => one.id)).size).toBe(2);
    // The same change on both sides is no second entry.
    expect(brief(joinSaved(mine, [entry("a", 4, "mine")], markOf))).toEqual(["a mine"]);
  });
});
