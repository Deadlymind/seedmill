/** The sign between the whole number and its decimals in a language: "." in English, "," in German. */
export function decimalSign(lang: string): "." | "," {
  return new Intl.NumberFormat(lang).formatToParts(1.5).some((part) => part.type === "decimal" && part.value === ",") ? "," : ".";
}

/**
 * A number as people type it: "1,000", "1.000,5", "10 000", "0,5" or "-3". A single sign that could mean both
 * things, as in "1,000", means what it means in the language of the page. Where only whole numbers make sense it
 * groups digits: nobody asks for 1.500 rows and means one and a half. Null for anything that is no number.
 */
export function readNumber(text: string, lang = "en", whole = false): number | null {
  // Spaces of all kinds and apostrophes only group digits.
  const plain = text.trim().replace(/[\s\u00a0\u202f'’_]/g, "").replace(/^[−–]/, "-");
  if (!/^[+-]?[\d.,]*(?:e[+-]?\d+)?$/i.test(plain) || !/\d/.test(plain)) return null;
  const points = plain.split(".").length - 1;
  const commas = plain.split(",").length - 1;
  let decimal: "." | "," | null;
  if (points && commas) {
    // The one that comes last splits off the decimals, the other one groups.
    decimal = plain.lastIndexOf(",") > plain.lastIndexOf(".") ? "," : ".";
    if ((decimal === "," ? commas : points) > 1) return null;
  } else if (points > 1 || commas > 1) {
    // Groups of three, or of two before the last one as in India: 10,00,000.
    if (!/^[+-]?\d{1,3}(?:[.,]\d{2,3})*[.,]\d{3}$/.test(plain)) return null;
    decimal = null;
  } else {
    const sign = commas ? "," : ".";
    const grouping = whole ? /^[+-]?[1-9]\d{0,2}[.,]\d{3}$/ : /^[+-]?\d{1,3}[.,]\d{3}$/;
    decimal = grouping.test(plain) && (whole || decimalSign(lang) !== sign) ? null : sign;
  }
  const groups = decimal === "," ? /\./g : decimal === "." ? /,/g : /[.,]/g;
  const value = Number(plain.replace(groups, "").replace(",", "."));
  return Number.isFinite(value) ? value : null;
}
