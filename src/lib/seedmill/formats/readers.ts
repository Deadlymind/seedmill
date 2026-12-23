import { strFromU8, unzipSync } from "fflate";
import ts from "typescript";
import type { Value } from "../types";

/**
 * Readers for the finished files, for the tests only. They are written from the rules of each format
 * and share nothing with the writers, so that a mistake cannot hide in both.
 */

/** A cell of a CSV file. Only quotes tell an empty text from a blank. */
export interface Cell {
  text: string;
  quoted: boolean;
}

/** RFC 4180. Throws where a strict reader would: a sign after a closing quote, or a quote that never closes. */
export function readCsvCells(text: string, delimiter = ","): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let at = 0;
  while (at < text.length) {
    let cell = "";
    const quoted = text[at] === '"';
    if (quoted) {
      at++;
      for (;;) {
        const end = text.indexOf('"', at);
        if (end < 0) throw new Error("A quote is not closed");
        cell += text.slice(at, end);
        at = end + 1;
        if (text[at] !== '"') break;
        cell += '"';
        at++;
      }
    } else {
      while (at < text.length && text[at] !== delimiter && text[at] !== "\n" && text[at] !== "\r") {
        if (text[at] === '"') throw new Error(`A quote in the middle of a cell: ${text.slice(Math.max(0, at - 20), at + 20)}`);
        cell += text[at++];
      }
    }
    row.push({ text: cell, quoted });
    if (at >= text.length) break;
    if (text[at] === delimiter) {
      at++;
      // A delimiter at the very end leaves one more, empty cell.
      if (at === text.length) row.push({ text: "", quoted: false });
      continue;
    }
    if (text[at] === "\r" && text[at + 1] === "\n") at++;
    if (text[at] !== "\n") throw new Error(`Something after a closed quote: ${text.slice(Math.max(0, at - 20), at + 20)}`);
    at++;
    rows.push(row);
    row = [];
  }
  if (row.length) rows.push(row);
  return rows;
}

export const readCsvText = (text: string, delimiter = ","): string[][] => readCsvCells(text, delimiter).map((row) => row.map((cell) => cell.text));

export interface XmlNode {
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (text: string): string =>
  text.replace(/&(#x?)?([^;]*);/g, (all, number: string | undefined, name: string) => {
    if (number) return String.fromCodePoint(number === "#x" ? parseInt(name, 16) : parseInt(name, 10));
    const sign = ENTITIES[name];
    if (sign === undefined) throw new Error(`Unknown entity ${all}`);
    return sign;
  });

const NAME = String.raw`[A-Za-z_\u00C0-\uFFFD][\w.\-\u00B7\u00C0-\uFFFD]*`;

/** A small XML parser that refuses what is not well formed. */
export function readXml(source: string): XmlNode {
  const text = source.replace(/^\uFEFF/, "").replace(/^<\?xml[^>]*\?>/, "");
  const root: XmlNode = { name: "", attributes: {}, children: [], text: "" };
  const open = [root];
  const pattern = new RegExp(`<(/?)(${NAME}(?::${NAME})?)((?:\\s+[\\w:.-]+="[^"<]*")*)\\s*(/?)>|([^<]+)|(<)`, "gu");
  for (const m of text.matchAll(pattern)) {
    const parent = open[open.length - 1];
    if (m[6]) throw new Error(`This is no tag: ${text.slice(m.index, m.index + 40)}`);
    if (m[5] !== undefined) {
      if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[\dA-Fa-f]+);)/.test(m[5])) throw new Error(`A bare ampersand: ${m[5].slice(0, 40)}`);
      // A reader turns line ends into \n before it looks at anything else. Only an escaped \r survives.
      parent.text += unescapeXml(m[5].replace(/\r\n?/g, "\n"));
    } else if (m[1]) {
      if (parent.name !== m[2]) throw new Error(`</${m[2]}> closes <${parent.name}>`);
      open.pop();
    } else {
      const attributes = Object.fromEntries([...m[3].matchAll(/([\w:.-]+)="([^"]*)"/g)].map(([, name, value]) => [name, unescapeXml(value)]));
      const node: XmlNode = { name: m[2], attributes, children: [], text: "" };
      parent.children.push(node);
      if (!m[4]) open.push(node);
    }
  }
  if (open.length !== 1 || root.children.length !== 1) throw new Error("The document does not have one closed root element");
  return root.children[0];
}

const child = (node: XmlNode, name: string): XmlNode | undefined => node.children.find((one) => one.name === name);

export interface Sheet {
  name: string;
  rows: Value[][];
  /** The format of each cell: "", "date", "datetime" or "time". */
  formats: string[][];
}

const columnOf = (ref: string): number => [...ref.replace(/\d+$/, "")].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** Opens a workbook the way a spreadsheet does: content types, then the workbook, its relations, its styles and its sheets. */
export function readXlsx(bytes: Uint8Array): Sheet[] {
  const files = unzipSync(bytes);
  const part = (path: string): XmlNode => {
    if (!files[path]) throw new Error(`The workbook has no ${path}`);
    return readXml(strFromU8(files[path]));
  };
  const types = part("[Content_Types].xml").children.filter((node) => node.name === "Override").map((node) => node.attributes.PartName);
  const [start] = part("_rels/.rels").children;
  const workbook = part(start.attributes.Target);
  const targets = new Map(part("xl/_rels/workbook.xml.rels").children.map((node) => [node.attributes.Id, `xl/${node.attributes.Target}`]));
  for (const target of targets.values()) if (!types.includes(`/${target}`)) throw new Error(`${target} has no content type`);
  const styles = part("xl/styles.xml");
  const codes = new Map((child(styles, "numFmts")?.children ?? []).map((node) => [node.attributes.numFmtId, node.attributes.formatCode]));
  const formats = (child(styles, "cellXfs")?.children ?? []).map((node) => codes.get(node.attributes.numFmtId) ?? "");
  return (child(workbook, "sheets")?.children ?? []).map((entry) => {
    const sheet = part(targets.get(entry.attributes["r:id"]) ?? "");
    const rows: Value[][] = [];
    const looks: string[][] = [];
    for (const row of child(sheet, "sheetData")?.children ?? []) {
      const values: Value[] = [];
      const look: string[] = [];
      for (const cell of row.children) {
        const i = columnOf(cell.attributes.r);
        if (Number(cell.attributes.r.replace(/^[A-Z]+/, "")) !== rows.length + 1) throw new Error(`Cell ${cell.attributes.r} is in row ${rows.length + 1}`);
        while (values.length < i) values.push(null);
        const raw = child(cell, "v")?.text ?? "";
        const { t } = cell.attributes;
        const text = child(child(cell, "is") ?? cell, "t")?.text;
        // _x000D_ stands for a sign that XML cannot hold.
        values.push(t === "inlineStr" ? (text ?? "").replace(/_x([\dA-Fa-f]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16))) : t === "b" ? raw === "1" : Number(raw));
        const code = formats[Number(cell.attributes.s ?? 0)] ?? "";
        look[i] = code.includes("y") ? (code.includes("h") ? "datetime" : "date") : code.includes("h") ? "time" : "";
      }
      rows.push(values);
      looks.push(look);
    }
    return { name: entry.attributes.name, rows, formats: looks };
  });
}

/** The moment that Excel shows for a number: its days begin on 30 December 1899. */
export function excelText(value: number, format: string): string {
  const iso = new Date(Math.round(value * 86400) * 1000 + Date.UTC(1899, 11, 30)).toISOString();
  return format === "date" ? iso.slice(0, 10) : format === "time" ? iso.slice(11, 19) : iso.slice(0, 19).replace("T", " ");
}

/** Runs a TypeScript file and returns what it exports. `modules` are the packages it may import. */
export function runTypeScript(source: string, modules: Record<string, unknown> = {}): Record<string, unknown> {
  const { outputText, diagnostics } = ts.transpileModule(source, { reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true } });
  if (diagnostics?.length) throw new Error(ts.flattenDiagnosticMessageText(diagnostics[0].messageText, "\n"));
  const exports: Record<string, unknown> = {};
  const load = (name: string): unknown => {
    if (!(name in modules)) throw new Error(`The file wants ${name}`);
    return modules[name];
  };
  new Function("exports", "require", "process", outputText)(exports, load, {});
  return exports;
}

/** What the compiler says about a TypeScript file under strict rules. */
export function checkTypeScript(source: string): string[] {
  const options: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, types: [] };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile } = host;
  host.getSourceFile = (name, ...rest) => (name === "rows.ts" ? ts.createSourceFile(name, source, ts.ScriptTarget.ES2022) : getSourceFile.call(host, name, ...rest));
  host.fileExists = (name) => name === "rows.ts" || fileExists.call(host, name);
  host.readFile = (name) => (name === "rows.ts" ? source : readFile.call(host, name));
  return ts.getPreEmitDiagnostics(ts.createProgram(["rows.ts"], options, host)).map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"));
}

export const joinBytes = (parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
