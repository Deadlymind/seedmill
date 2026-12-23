import { describe, expect, it } from "vitest";
import { CsvMeter } from "./csv-meter";
import { flowerOf } from "./flower";
import { cellText, FIRST_GARDEN, type Garden, MOST_ROWS, RACK, readGarden, sameGarden, schemaOf } from "./garden";
import { gardenChecksum } from "./seedmill/checksum";
import { compileSchema } from "./seedmill/compile";
import { renderText } from "./seedmill/formats";
import { DEFAULT_EXPORT_OPTIONS } from "./seedmill/formats/options";
import { decodeSchema, encodeSchema } from "./seedmill/schema";

const grown = (garden: Garden) => compileSchema(schemaOf(garden)).tables[0];
const bytesOf = (garden: Garden) => new TextEncoder().encode(renderText([grown(garden)], DEFAULT_EXPORT_OPTIONS)).length;

describe("the garden on the home page", () => {
  it("grows every packet of the rack, each with a name of its own", () => {
    const all = { ...FIRST_GARDEN, rows: 100, sown: RACK.map((type) => type.id) };
    const table = grown(all);
    expect(table.errors).toEqual([]);
    expect(new Set(table.columns.map((column) => column.name)).size).toBe(RACK.length);
    expect(table.row(99)).toHaveLength(RACK.length);
    // These two need a second table.
    expect(all.sown).not.toContain("foreign_key");
    expect(all.sown).not.toContain("lookup");
  });

  it("has the same rows in a small bed, in a large one, and behind the link to the generator", () => {
    const small = grown({ ...FIRST_GARDEN, rows: 100 });
    const large = grown({ ...FIRST_GARDEN, rows: MOST_ROWS });
    const linked = compileSchema(decodeSchema(encodeSchema(schemaOf(FIRST_GARDEN)))).tables[0];
    for (const row of [0, 7, 99]) {
      expect(large.row(row)).toEqual(small.row(row));
      expect(linked.row(row)).toEqual(small.row(row));
    }
  });

  it("opens whatever was kept, as far as it makes sense", () => {
    expect(readGarden(JSON.parse(JSON.stringify(FIRST_GARDEN)))).toEqual(FIRST_GARDEN);
    expect(readGarden({ seed: "s".repeat(90), rows: 1e9, locale: "xx-XX", sown: ["email", "email", "gone", 7, "foreign_key", "city"] })).toEqual({ seed: "s".repeat(64), rows: MOST_ROWS, locale: "en-US", sown: ["email", "city"] });
    expect(readGarden({ seed: "s", rows: -4, locale: "de-DE", sown: [] })).toEqual({ seed: "s", rows: 100, locale: "de-DE", sown: [] });
    for (const wrong of [null, undefined, "text", {}, { seed: 1, rows: 100, sown: [] }, { seed: "s", rows: "100", sown: [] }, { seed: "s", rows: 100 }]) expect(readGarden(wrong)).toBeNull();
    expect(sameGarden(FIRST_GARDEN, { ...FIRST_GARDEN, sown: [...FIRST_GARDEN.sown] })).toBe(true);
    expect(sameGarden(FIRST_GARDEN, { ...FIRST_GARDEN, sown: [...FIRST_GARDEN.sown].reverse() })).toBe(false);
  });

  it("writes a cell as it stands in the file", () => {
    expect([null, 12.5, 12.5, true, "a"].map((value, index) => cellText(value, index === 1 ? 2 : undefined))).toEqual(["", "12.50", "12.5", "true", "a"]);
  });
});

describe("the size on the wheel", () => {
  it("is the size of the file, whichever way the wheel is turned", () => {
    for (const garden of [FIRST_GARDEN, { ...FIRST_GARDEN, locale: "de-DE", sown: ["full_name", "city", "lorem_sentence", "boolean"] } as Garden]) {
      const meter = new CsvMeter(grown({ ...garden, rows: MOST_ROWS }));
      for (const rows of [1000, 100, 137, 2450, 1000, 199]) expect(meter.bytes(rows), String(rows)).toBe(bytesOf({ ...garden, rows }));
    }
  });

  it("goes on where the time was up", () => {
    const meter = new CsvMeter(grown({ ...FIRST_GARDEN, rows: MOST_ROWS }));
    expect(meter.bytes(5000, performance.now() - 1)).toBeNull();
    let rounds = 0;
    let bytes: number | null = null;
    while (bytes === null && rounds++ < 10_000) bytes = meter.bytes(5000, performance.now() + 0.5);
    expect(bytes).toBe(bytesOf({ ...FIRST_GARDEN, rows: 5000 }));
  });
});

describe("the flower of a garden", () => {
  const sumOf = (seed: string) => gardenChecksum([grown({ ...FIRST_GARDEN, seed })]);

  it("is the same for the same rows and another one for other rows", () => {
    expect(flowerOf(sumOf("barley-2048"))).toEqual(flowerOf(sumOf("barley-2048")));
    const seeds = Array.from({ length: 150 }, (_, index) => `seed ${index}`);
    const flowers = new Set(seeds.map((seed) => JSON.stringify(flowerOf(sumOf(seed)))));
    // 150 out of 390,000: two alike are possible, but rare.
    expect(flowers.size).toBeGreaterThan(147);
  });

  it("can be drawn from any number", () => {
    for (const sum of [0, 1, 2 ** 32 - 1, 123_456_789, Number.MAX_SAFE_INTEGER]) {
      const text = JSON.stringify(flowerOf(sum));
      expect(text).not.toMatch(/NaN|undefined|null|Infinity/);
      expect(flowerOf(sum).length).toBeGreaterThan(4);
    }
  });
});
