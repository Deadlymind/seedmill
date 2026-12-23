// Where an error of the compiler belongs on the page, so that the right field is marked and gets the cursor.

/** The setting that decides about a kind of field. What is wrong with the field is nearly always wrong there. */
const MAIN: Record<string, string> = {
  uuid_v7: "start",
  foreign_key: "table",
  date: "from",
  datetime: "from",
  time: "from",
  custom_list: "values",
  regex: "pattern",
  template: "template",
  lookup: "via",
  formula: "formula",
};

/** "name", the key of a setting, or null when no single one is to blame. */
export function faultOf(type: string, message: string): string | null {
  if (/^(?:Give this field a name\.|Another field is already called )/.test(message)) return "name";
  if (message.startsWith("One each is not possible")) return "distribution";
  if (message === "The end is not a valid date and time.") return "to";
  return MAIN[type] ?? null;
}

/** Whether an error of a table is one of its name. All others are about its rows and fields. */
export const isNameFault = (message: string): boolean => /^(?:Give the table a name\.|Two tables are called )/.test(message);
