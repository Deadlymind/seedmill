import { describe, expect, it } from "vitest";
import { decimalSign, readNumber } from "./numbers";

describe("readNumber", () => {
  it("knows the decimal sign of a language", () => {
    expect(["en", "de", "fr", "es", "ru", "ja", "pl"].map(decimalSign)).toEqual([".", ",", ",", ",", ",", ".", ","]);
  });
  it("reads what people type", () => {
    const cases: [text: string, value: number | null][] = [
      ["42", 42],
      [" 1000 ", 1000],
      ["10 000", 10_000],
      ["1\u202f000\u202f000", 1_000_000],
      ["1'000", 1000],
      ["-3.5", -3.5],
      ["−7", -7],
      ["0,5", 0.5],
      [".5", 0.5],
      ["5.", 5],
      ["1,000,000", 1_000_000],
      ["1.000.000", 1_000_000],
      ["1,234.5", 1234.5],
      ["1.234,5", 1234.5],
      ["1e3", 1000],
      ["10,00,000", 1_000_000],
      ["1,2,3", null],
      ["1.5.2026", null],
      ["", null],
      ["-", null],
      ["abc", null],
      ["12px", null],
      ["1,2.3,4", null],
      ["1.2.3,4,5", null],
      [".", null],
    ];
    for (const [text, value] of cases) expect(readNumber(text), text).toBe(value);
  });
  it("lets the language decide when a sign could mean both", () => {
    expect(readNumber("1,000", "en")).toBe(1000);
    expect(readNumber("1,000", "de")).toBe(1);
    expect(readNumber("1.000", "de")).toBe(1000);
    expect(readNumber("1.000", "en")).toBe(1);
    // Four digits after the sign cannot be a group.
    expect(readNumber("1,0005", "en")).toBe(1.0005);
  });
  it("reads the digits of other scripts", () => {
    for (const text of ["১২৫০", "١٢٥٠", "۱۲۵۰", "१२५०", "１２５０", "১,২৫০", "١٬٢٥٠", "１，２５０"]) expect(readNumber(text, "en", true), text).toBe(1250);
    expect(readNumber("٣٫٥", "ar")).toBe(3.5);
    expect(readNumber("١٬٢٣٤٫٥", "ar")).toBe(1234.5);
    expect(readNumber("٠٫٢٥٠", "ar")).toBe(0.25);
    expect(readNumber("१.५", "hi")).toBe(1.5);
    expect(readNumber("－７", "ja")).toBe(-7);
    expect(readNumber("٣٫٥٫١", "ar")).toBe(null);
    expect(readNumber("٫", "ar")).toBe(null);
  });
  it("takes back every number that the page writes, in all its languages", () => {
    const languages = ["en", "de", "fr", "es", "pt", "it", "nl", "pl", "ru", "uk", "tr", "ar", "hi", "bn", "ur", "id", "vi", "ja", "ko", "zh", "ar-EG", "fa", "de-CH", "en-IN"];
    for (const lang of languages) {
      const write = new Intl.NumberFormat(lang, { maximumFractionDigits: 6 });
      for (const value of [0, 7, 100, 1000, 12_500, 1_234_567, 10_000_000, -42, -1000, 0.5, 3.14, 0.125, 1.125, 1234.5, -0.25]) expect(readNumber(write.format(value), lang), `${write.format(value)} in ${lang}`).toBe(value);
    }
  });
  it("groups digits where only whole numbers make sense, in every language", () => {
    for (const lang of ["en", "de", "fr", "ja"]) for (const text of ["1.500", "1,500", "1 500", "1500", "1'500"]) expect(readNumber(text, lang, true), `${text} in ${lang}`).toBe(1500);
    expect(readNumber("12.5", "en", true)).toBe(12.5);
    expect(readNumber("0.500", "en", true)).toBe(0.5);
    expect(readNumber("1.500", "en")).toBe(1.5);
  });
});
