import { locale, t } from "@/i18n";
import { formatCount, isolate } from "@/lib/format";

// The compiler and worker return English errors. Match the entire diagnostic
// at the display boundary so switching language doesn't recompile the schema.
// Captured identifiers, quoted tokens, ranges and filters are never translated.
const patterns: [RegExp, string, ...string[]][] = [
  [/^Two tables are called "([\s\S]*)"\. Table names must be different\.$/, 'Two tables are called "{name}". Table names must be different.', "name"],
  [/^Another field is already called "([\s\S]*)"\.$/, 'Another field is already called "{name}".', "name"],
  [/^Unknown field type "([\s\S]*)"\.$/, 'Unknown field type "{name}".', "name"],
  [/^There is no field called "([\s\S]*)"\.$/, 'There is no field called "{name}".', "name"],
  [/^There is no table called "([\s\S]*)"\.$/, 'There is no table called "{name}".', "name"],
  [/^Table "([\s\S]*)" has no field called "([\s\S]*)"\.$/, 'Table "{table}" has no field called "{field}".', "table", "field"],
  [/^Unknown function "([\s\S]*)"$/, 'Unknown function "{name}"', "name"],
  [/^Unknown filter "([\s\S]*)"\. Available: (.+)$/, 'Unknown filter "{name}". Available: {filters}', "name", "filters"],
  [/^Unexpected "([\s\S])" at position (\d+)$/, 'Unexpected "{token}" at position {position}', "token", "position"],
  [/^Unexpected "([\s\S]*)"$/, 'Unexpected "{token}"', "token"],
  [/^Nothing to repeat before "([\s\S])"$/, 'Nothing to repeat before "{token}"', "token"],
  [/^Quantifier (\{\d+,\d+\}) is out of order$/, "Quantifier {range} is out of order", "range"],
  [/^"([\s\S]*)" is not a foreign key\.$/, '"{name}" is not a foreign key.', "name"],
  [/^One each is not possible: "([\s\S]*)" has only one row\.$/, 'One each is not possible: "{name}" has only one row.', "name"],
  [/^One each is not possible: "([\s\S]*)" has only ([\d,]+) rows\.$/, 'One each is not possible: "{name}" has only {rows} rows.', "name", "rows"],
  [/^Range ([\s\S]+) is out of order$/, "Range {range} is out of order", "range"],
  [/^Range ([\s\S]+) is too large$/, "Range {range} is too large", "range"],
  // Put together in the engine from its limits, so they are written out here for the list of texts.
  [/^Quantifiers above 1000 are not supported$/, "Quantifiers above 1000 are not supported"],
  [/^This pattern can produce values longer than 10,000 characters$/, "This pattern can produce values longer than 10,000 characters"],
];

export function diagnostic(message: string): string {
  if (locale() === "en") return message;
  for (const [pattern, key, ...names] of patterns) {
    const match = pattern.exec(message);
    if (match) return t(key, Object.fromEntries(names.map((name, i) => [name, isolate(match[i + 1])])));
  }

  const expected = /^Expected "([^"]+)" but found ("[\s\S]*"|the end of the formula)$/.exec(message);
  if (expected) {
    const found = expected[2] === "the end of the formula" ? t("the end of the formula") : isolate(expected[2]);
    return t('Expected "{token}" but found {found}', { token: isolate(expected[1]), found });
  }

  const args = /^(\w+)\(\) takes (at least )?(\d+)(?: to (\d+))? arguments?$/.exec(message);
  if (args) {
    const min = formatCount(Number(args[3]));
    const amount = args[2] ? t("at least {min}", { min }) : args[4] ? t("{min} to {max}", { min, max: formatCount(Number(args[4])) }) : min;
    return t("{fn}() takes {amount} arguments", { fn: isolate(args[1]), amount });
  }
  return t(message);
}
