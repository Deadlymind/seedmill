import { strToU8, Zip, ZipDeflate } from "fflate";
import type { Column } from "../compile";
import type { Value } from "../types";
import { xmlAttribute, xmlEscape } from "./text";

/**
 * A minimal streaming XLSX writer. An .xlsx file is a ZIP of XML parts; rows are written
 * into the sheet part and compressed as they arrive, so a large workbook never has to be
 * held in memory uncompressed.
 */

/** Excel's hard limit on rows in one sheet, including the header row. */
export const XLSX_MAX_ROWS = 1048576;
const MAX_CELL_CHARS = 32767;

export interface SheetPlan {
  name: string;
  columns: Column[];
}

export function columnLetters(index: number): string {
  let out = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
}

/** Sheet names: at most 31 characters, none of \ / ? * [ ] :, unique without regard to case. */
export function sheetNames(wanted: string[]): string[] {
  const used = new Set<string>();
  return wanted.map((raw, i) => {
    const base = raw.replace(/[\\/?*[\]:]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 31) || `Sheet${i + 1}`;
    let name = base;
    for (let k = 2; used.has(name.toLowerCase()); k++) {
      const suffix = ` (${k})`;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";

const STYLES =
  `${XML_HEAD}<styleSheet xmlns="${NS_MAIN}">` +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  "</styleSheet>";

function columnWidth(column: Column): number {
  switch (column.kind) {
    case "integer":
    case "bigint":
    case "number":
    case "boolean":
      return Math.max(10, Math.min(30, column.name.length + 3));
    case "uuid":
      return 38;
    case "text":
      return 48;
    case "datetime":
    case "datetimetz":
      return 22;
    default:
      return Math.max(16, Math.min(40, column.name.length + 6));
  }
}

function textCell(ref: string, text: string, style = ""): string {
  const clipped = text.length > MAX_CELL_CHARS ? text.slice(0, MAX_CELL_CHARS) : text;
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(clipped).replaceAll("\r", "")}</t></is></c>`;
}

export class XlsxStream {
  private readonly zip: Zip;
  private pending: Uint8Array[] = [];
  private sheet: ZipDeflate | null = null;
  private letters: string[] = [];
  private rowNumber = 0;

  constructor(private readonly sheets: SheetPlan[]) {
    this.zip = new Zip((error, chunk) => {
      if (error) throw error;
      this.pending.push(chunk);
    });
    const count = sheets.length;
    const sheetIds = sheets.map((_, i) => i + 1);
    this.file(
      "[Content_Types].xml",
      `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheetIds.map((id) => `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
        "</Types>",
    );
    this.file(
      "_rels/.rels",
      `${XML_HEAD}<Relationships xmlns="${NS_PKG_REL}"><Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    );
    this.file(
      "xl/workbook.xml",
      `${XML_HEAD}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}"><sheets>` +
        sheets.map((s, i) => `<sheet name="${xmlAttribute(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
        "</sheets></workbook>",
    );
    this.file(
      "xl/_rels/workbook.xml.rels",
      `${XML_HEAD}<Relationships xmlns="${NS_PKG_REL}">` +
        sheetIds.map((id) => `<Relationship Id="rId${id}" Type="${NS_REL}/worksheet" Target="worksheets/sheet${id}.xml"/>`).join("") +
        `<Relationship Id="rId${count + 1}" Type="${NS_REL}/styles" Target="styles.xml"/></Relationships>`,
    );
    this.file("xl/styles.xml", STYLES);
  }

  private file(name: string, content: string) {
    const entry = new ZipDeflate(name, { level: 6 });
    this.zip.add(entry);
    entry.push(strToU8(content), true);
  }

  /** The compressed bytes produced since the last call. */
  take(): Uint8Array[] {
    const out = this.pending;
    this.pending = [];
    return out;
  }

  /** Starts sheet `index` (in plan order) and writes its header row. */
  beginSheet(index: number, header: boolean) {
    const plan = this.sheets[index];
    this.letters = plan.columns.map((_, i) => columnLetters(i));
    this.sheet = new ZipDeflate(`xl/worksheets/sheet${index + 1}.xml`, { level: 4 });
    this.zip.add(this.sheet);
    this.rowNumber = 0;
    let xml = `${XML_HEAD}<worksheet xmlns="${NS_MAIN}">`;
    if (header) xml += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
    xml += "<cols>" + plan.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${columnWidth(c)}" customWidth="1"/>`).join("") + "</cols><sheetData>";
    if (header) {
      this.rowNumber = 1;
      xml += '<row r="1">' + plan.columns.map((c, i) => textCell(`${this.letters[i]}1`, c.name, ' s="1"')).join("") + "</row>";
    }
    this.sheet.push(strToU8(xml));
  }

  writeRows(rows: Value[][]) {
    if (!this.sheet) throw new Error("No sheet is open");
    const letters = this.letters;
    let xml = "";
    for (const row of rows) {
      const r = ++this.rowNumber;
      xml += `<row r="${r}">`;
      for (let i = 0; i < row.length; i++) {
        const value = row[i];
        if (value === null) continue;
        if (typeof value === "number") xml += `<c r="${letters[i]}${r}"><v>${value}</v></c>`;
        else if (typeof value === "boolean") xml += `<c r="${letters[i]}${r}" t="b"><v>${value ? 1 : 0}</v></c>`;
        else xml += textCell(letters[i] + r, value);
      }
      xml += "</row>";
    }
    this.sheet.push(strToU8(xml));
  }

  endSheet() {
    if (!this.sheet) return;
    this.sheet.push(strToU8("</sheetData></worksheet>"), true);
    this.sheet = null;
  }

  end() {
    this.endSheet();
    this.zip.end();
  }
}
