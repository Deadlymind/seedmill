import { readFile } from "node:fs/promises";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { readCsvText, readXlsx, readXml, runTypeScript } from "../src/lib/seedmill/formats/readers";
import { calm, covered, overflow, settle, shoot, sizes, torn, watch } from "./site";

/** Opens a page and waits until it listens. */
async function open(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await page.waitForFunction(() => document.documentElement.dataset.loadout === "ready");
}
/** Presses a button and gives back the file that it saves. */
async function saved(page: Page, act: () => Promise<unknown>): Promise<{ name: string; text: string; bytes: Uint8Array }> {
  const [download] = await Promise.all([page.waitForEvent("download"), act()]);
  const bytes = new Uint8Array(await readFile(await download.path()));
  return { name: download.suggestedFilename(), text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes), bytes };
}
/** A picture for the eye, once everything that glides in has arrived. */
async function picture(page: Page, name: string, whole = false): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY).map((one) => one.finished.catch(() => undefined))));
  await shoot(page, name, whole);
}

const grid = (page: Page) => page.getByRole("grid");
/** The packet at the head of a column. */
const packet = (page: Page, name: string) => grid(page).getByRole("columnheader").filter({ has: page.getByText(name, { exact: true }) }).getByRole("button").first();
const heads = (page: Page) => grid(page).locator(".crop-name").allInnerTexts();
/** The cells of a row, as far as they are on the page. */
const rowOf = (page: Page, row: number) => grid(page).locator(`[aria-rowindex="${row + 1}"] [role="gridcell"]`).allInnerTexts();
const side = (page: Page) => page.getByRole("complementary", { name: "Settings" });
const tab = (page: Page, name: string) => page.getByRole("group", { name: "Tables" }).getByRole("button", { name: new RegExp(`\\b${name}\\b`) });
const view = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const show = async (page: Page, name: string) => {
  await view(page, name).check({ force: true });
};
const download = (page: Page) => page.locator(".harvest-bar").getByRole("button", { name: /^Download / });
const undo = (page: Page) => page.locator(".work-steps").getByRole("button", { name: "Undo" });
const redo = (page: Page) => page.locator(".work-steps").getByRole("button", { name: "Redo" });
const toast = (page: Page, text: string | RegExp) => page.locator("[data-kit]").getByText(text).first();
/** Opens one of the ready gardens. It is there once its name has left the address. */
const plant = async (page: Page, id: string): Promise<void> => {
  await open(page, `/generator/?template=${id}`);
  await page.waitForFunction(() => !window.location.search.includes("template"));
};

/** Two clicks as a hand makes them: the second one comes when the page has already answered the first. */
async function twice(page: Page, what: Locator, part = 0.5): Promise<void> {
  await what.scrollIntoViewIfNeeded();
  const box = await what.boundingBox();
  if (!box) throw new Error("There is nothing to click");
  await page.mouse.move(box.x + box.width * part, box.y + box.height / 2);
  for (const clickCount of [1, 2]) {
    await page.mouse.down({ clickCount });
    await page.mouse.up({ clickCount });
    await page.waitForTimeout(110);
  }
}

/** What the version before this one wrote down, letter by letter. */
const OLD_WORK = {
  schema: {
    version: 1,
    seed: "old seed",
    locale: "de-DE",
    tables: [
      {
        name: "kunden",
        rows: 40,
        fields: [
          { name: "id", type: "row_number", options: { start: 1, step: 1 } },
          { name: "name", type: "full_name", options: { style: "first_last", person: "A" } },
          { name: "email", type: "email", blank: 10, options: { unique: true, person: "A" } },
        ],
      },
      {
        name: "bestellungen",
        rows: 90,
        fields: [
          { name: "id", type: "row_number", options: { start: 1, step: 1 } },
          { name: "kunden_id", type: "foreign_key", options: { table: "kunden", field: "id", distribution: "skewed" } },
          { name: "preis", type: "decimal", options: { min: 1, max: 50, decimals: 2 } },
          { name: "menge", type: "integer", options: { min: 1, max: 9 } },
          { name: "summe", type: "formula", options: { formula: "round(preis * menge, 2)", decimals: 2 } },
        ],
      },
    ],
  },
  activeTable: 1,
  exportOptions: { format: "json", allTables: false, csv: { delimiter: ";", header: true, quoting: "minimal", lineEnding: "crlf", bom: true, nullText: "" }, json: { layout: "ndjson", pretty: false, nested: false, omitNull: false }, sql: { dialect: "mysql", createTable: true, dropTable: false, batch: 50, transaction: true }, xml: { root: "", row: "row", declaration: true, indent: true } },
};
const OLD_SAVED = [{ id: "s1", name: "Alte Kunden", savedAt: 1_760_000_000_000, schema: OLD_WORK.schema }];

test.describe("home page", () => {
  test("a garden is grown with the keyboard alone, and its rows are the rows of the file", async ({ page }) => {
    const problems = watch(page);
    await open(page, "/");
    await settle(page);
    // The sample on a packet stays on one line: a second one would vanish in the soil.
    expect(await page.locator(".packet .packet-sample").evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().height > 26).map((one) => one.textContent))).toEqual([]);
    const wheel = page.getByRole("slider", { name: "Rows" });
    await expect(wheel).toHaveAttribute("aria-valuenow", "1000");
    await wheel.focus();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Shift+ArrowUp");
    await expect(wheel).toHaveAttribute("aria-valuenow", "2100");
    await page.keyboard.press("ArrowDown");
    await expect(wheel).toHaveAttribute("aria-valuenow", "2000");
    // One more packet, and one less.
    const garden = page.getByRole("region", { name: "Your garden" });
    await page.getByRole("region", { name: "Seed packets" }).getByRole("button", { name: /^First name/ }).first().focus();
    await page.keyboard.press("Enter");
    await expect(garden.getByRole("columnheader")).toHaveCount(6 + 1);
    await garden.getByRole("button", { name: "Pull out Currency amount" }).focus();
    await page.keyboard.press("Enter");
    await expect(garden.getByRole("columnheader")).toHaveCount(5 + 1);
    // The bed shows the newest rows.
    const row = garden.getByRole("row").nth(1);
    const first = await row.getByRole("cell").allInnerTexts();
    const place = Number((await row.getByRole("rowheader").innerText()).replace(",", ""));
    const file = await saved(page, async () => {
      await page.getByRole("button", { name: "Download CSV" }).focus();
      await page.keyboard.press("Enter");
    });
    const rows = readCsvText(file.text);
    expect(file.name).toBe("people.csv");
    expect(rows).toHaveLength(2001);
    expect(rows[0]).toEqual(["name", "email", "city", "date", "first_name"]);
    expect(rows[place]).toEqual(first);
    await page.keyboard.press("Control+z");
    await expect(garden.getByRole("columnheader")).toHaveCount(6 + 1);
    expect(problems).toEqual([]);
  });

  test("the number in the wheel can be typed, and nothing moves at the first touch", async ({ page }) => {
    await open(page, "/");
    await settle(page);
    const wheel = page.getByRole("slider", { name: "Rows" });
    const rows = page.getByRole("spinbutton", { name: "Rows" });
    // Where the next part of the page begins, however far it is scrolled.
    const rack = () => page.getByRole("region", { name: "Seed packets" }).evaluate((one) => Math.round(one.getBoundingClientRect().top + scrollY));
    const before = await rack();
    // A point before three digits groups them. Nobody asks for one and a half rows.
    await rows.fill("2.500");
    await rows.press("Tab");
    await expect(wheel).toHaveAttribute("aria-valuenow", "2500");
    await expect(rows).toHaveValue("2,500");
    await expect(page.getByRole("link", { name: "Open this garden" }).first()).toBeVisible();
    expect(await rack()).toBe(before);
    // As many rows as asked, in the bed and in the file. The bed keeps its height.
    const garden = page.getByRole("region", { name: "Your garden" });
    const high = () => garden.evaluate((one) => one.getBoundingClientRect().height);
    const bed = await high();
    await rows.fill("3");
    await rows.press("Tab");
    await expect(garden.getByRole("rowheader")).toHaveText(["1", "2", "3"]);
    expect(await high()).toBe(bed);
    const file = await saved(page, () => page.getByRole("button", { name: "Download CSV" }).click());
    expect(readCsvText(file.text)).toHaveLength(4);
    // The row that is followed down to its roots is one of them.
    await expect(page.getByRole("spinbutton", { name: "Row", exact: true })).toHaveValue("3");
    await rows.fill("0");
    await rows.press("Tab");
    await expect(rows).toHaveValue("1");
    await expect(page.getByText("The smallest number here is 1.")).toBeVisible();
    await expect(page.getByRole("spinbutton", { name: "Row", exact: true })).toHaveValue("1");
    // With the keys the wheel goes on in full hundreds.
    await wheel.press("ArrowUp");
    await expect(wheel).toHaveAttribute("aria-valuenow", "100");
    // Whoever types at once after getting there replaces the number, and nothing is lost of what they type.
    await rows.focus();
    await page.keyboard.type("1730");
    await expect(rows).toHaveValue("1730");
    await page.keyboard.press("Enter");
    await expect(wheel).toHaveAttribute("aria-valuenow", "1730");
  });

  test("a seed that somebody typed is one step away after the dice", async ({ page }) => {
    await open(page, "/");
    const garden = page.getByRole("region", { name: "Your garden" });
    const seed = garden.getByRole("textbox", { name: "Seed" });
    const first = await garden.getByRole("row").nth(1).innerText();
    await seed.fill("Oma's beets");
    await expect(garden.getByRole("row").nth(1)).not.toHaveText(first);
    const mine = await garden.getByRole("row").nth(1).innerText();
    await garden.getByRole("button", { name: "New seed" }).click();
    await expect(seed).not.toHaveValue("Oma's beets");
    await garden.getByRole("button", { name: "Back to Oma's beets" }).click();
    await expect(seed).toHaveValue("Oma's beets");
    expect(await garden.getByRole("row").nth(1).innerText()).toBe(mine);
    await garden.getByRole("button", { name: "Back to barley-2048" }).click();
    expect(await garden.getByRole("row").nth(1).innerText()).toBe(first);
  });

  test("the garden goes along to the generator", async ({ page }) => {
    await open(page, "/");
    await page.getByRole("region", { name: "Your garden" }).getByRole("button", { name: "Pull out City" }).click();
    const first = await page.getByRole("region", { name: "Your garden" }).getByRole("row").nth(1).getByRole("cell").allInnerTexts();
    await page.getByRole("link", { name: "Open this garden" }).first().click();
    await expect(tab(page, "people")).toHaveAttribute("aria-pressed", "true");
    expect(await heads(page)).toEqual(["name", "email", "date", "price"]);
    expect(await rowOf(page, 1)).toEqual(first);
    expect(new URL(page.url()).hash).toBe("");
  });
});

test.describe("generator", () => {
  test("a column is added, changed, undone and redone, and the file holds it", async ({ page }) => {
    const problems = watch(page);
    await open(page, "/generator/");
    await settle(page);
    const before = await heads(page);
    await page.getByRole("button", { name: "Add a field" }).first().click();
    const rack = page.getByRole("dialog", { name: "Add a field" });
    await picture(page, "generator-types");
    await rack.getByRole("searchbox", { name: "Search field types" }).fill("yes no");
    await expect(rack.getByRole("status")).toContainText("Boolean");
    await page.keyboard.press("Enter");
    await expect(rack).toHaveCount(0);
    // Its name can be typed at once.
    await page.keyboard.type("likes_kale");
    await expect(packet(page, "likes_kale")).toBeVisible();
    await expect(packet(page, "likes_kale")).toHaveAttribute("aria-pressed", "true");
    await side(page).getByRole("spinbutton", { name: "Blank" }).or(side(page).getByRole("textbox", { name: "Blank" })).first().fill("50");
    const file = await saved(page, () => download(page).click());
    const rows = readCsvText(file.text);
    expect(file.name).toBe("customers.csv");
    expect(rows).toHaveLength(201);
    expect(rows[0].at(-1)).toBe("likes_kale");
    const last = rows.slice(1).map((row) => row.at(-1));
    expect(new Set(last)).toEqual(new Set(["true", "false", ""]));
    const blank = last.filter((value) => value === "").length;
    expect(blank).toBeGreaterThan(70);
    expect(blank).toBeLessThan(130);
    await expect(page.locator(".bar-size")).toContainText("Downloaded customers.csv: 200 rows");

    await undo(page).click();
    await undo(page).click();
    await undo(page).click();
    await expect.poll(() => heads(page)).toEqual(before);
    await expect(undo(page)).toBeDisabled();
    await redo(page).click();
    await redo(page).click();
    await expect(packet(page, "likes_kale")).toBeVisible();
    await packet(page, "likes_kale").click();
    await side(page).getByRole("button", { name: "Delete" }).click();
    await expect(toast(page, /Deleted .*likes_kale/)).toBeVisible();
    await expect(packet(page, "likes_kale")).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).last().click();
    await expect(packet(page, "likes_kale")).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("every kind of file holds the rows of the table", async ({ page }) => {
    await open(page, "/generator/");
    await tab(page, "products").click();
    const shown = await rowOf(page, 1);
    const names = await heads(page);
    const format = page.getByRole("combobox", { name: "Format" });
    const take = async (label: string) => {
      await format.selectOption({ label });
      return saved(page, () => page.getByRole("button", { name: `Download ${label}`, exact: true }).click());
    };
    const csv = await take("CSV");
    const rows = readCsvText(csv.text);
    expect(rows).toHaveLength(61);
    expect(rows[0]).toEqual(names);
    expect(rows[1]).toEqual(shown);
    const tsv = await take("TSV");
    expect(readCsvText(tsv.text, "\t")).toEqual(rows);

    const json = JSON.parse((await take("JSON")).text) as Record<string, unknown>[];
    expect(json).toHaveLength(60);
    const same = (record: Record<string, unknown>, row: string[]) => names.forEach((name, column) => (record[name] === null ? expect(row[column]).toBe("") : typeof record[name] === "number" ? expect(record[name]).toBe(Number(row[column])) : expect(String(record[name])).toBe(row[column])));
    json.forEach((record, index) => same(record, rows[index + 1]));

    const sql = (await take("SQL")).text;
    expect(sql).toContain('CREATE TABLE "products"');
    expect(sql.match(/^ {2}\(|^\(/gm)).toHaveLength(60);
    const sheets = readXlsx((await take("Excel")).bytes);
    expect(sheets.map((sheet) => sheet.name)).toEqual(["products"]);
    expect(sheets[0].rows).toHaveLength(61);
    const xml = readXml((await take("XML")).text);
    expect(xml.children).toHaveLength(60);
    const typed = runTypeScript((await take("TypeScript")).text);
    expect(Object.values(typed).find(Array.isArray)).toHaveLength(60);
    const prisma = (await take("Prisma seed")).text;
    expect(prisma).toContain("createMany");
    const parquet = (await take("Parquet")).bytes;
    expect(strFromU8(parquet.slice(0, 4))).toBe("PAR1");
    expect(strFromU8(parquet.slice(-4))).toBe("PAR1");

    // All tables: a file for each, and every key in them leads somewhere.
    await format.selectOption({ label: "CSV" });
    await page.getByRole("checkbox", { name: "All 4 tables" }).check();
    const zip = await saved(page, () => download(page).click());
    expect(zip.name).toBe("seedmill-export.zip");
    const files = Object.fromEntries(Object.entries(unzipSync(zip.bytes)).map(([name, bytes]) => [name, readCsvText(strFromU8(bytes))]));
    expect(Object.fromEntries(Object.entries(files).map(([name, all]) => [name, all.length - 1]))).toEqual({ "customers.csv": 200, "products.csv": 60, "orders.csv": 600, "order_lines.csv": 1500 });
    expect(files["products.csv"]).toEqual(rows);
    const column = (file: string, name: string) => files[file].slice(1).map((row) => row[files[file][0].indexOf(name)]);
    const orders = new Set(column("orders.csv", "id"));
    expect(column("order_lines.csv", "order_id").every((key) => orders.has(key))).toBe(true);
    const customers = new Set(column("customers.csv", "id"));
    expect(column("orders.csv", "customer_id").every((key) => customers.has(key))).toBe(true);
  });

  test("the file is shown as it will be, and its settings are followed", async ({ page }) => {
    await open(page, "/generator/");
    await show(page, "File");
    const shown = page.locator(".file pre");
    await expect(shown).toContainText("id,name,email");
    await expect(page.locator(".formats label").filter({ hasText: "Parquet" }).locator("small")).toHaveText(/KB$/);
    await picture(page, "generator-file");
    await side(page).getByRole("combobox", { name: "Delimiter" }).selectOption(";");
    await side(page).getByRole("combobox", { name: "Line endings" }).selectOption("crlf");
    await side(page).getByRole("checkbox", { name: "Byte order mark" }).check();
    await expect(shown).toContainText("id;name;email");
    const file = await saved(page, () => download(page).click());
    expect(file.text.charCodeAt(0)).toBe(0xfeff);
    expect(file.text.slice(1).split("\r\n")).toHaveLength(202);
    expect(file.text.replaceAll("\r\n", "")).not.toContain("\n");
    const lines = (await shown.innerText()).replaceAll("\r", "").split("\n");
    expect(file.text.split("\r\n").slice(0, lines.length)).toEqual(lines);
    // The sizes on the labels are the sizes of the files.
    const label = page.locator(".formats label").filter({ hasText: "JSON" }).locator("small");
    await side(page).getByRole("radio", { name: /^JSON/ }).check({ force: true });
    const json = await saved(page, () => download(page).click());
    await expect(label).toHaveText(`${(Math.round(json.bytes.length / 100) / 10).toLocaleString("en")} KB`);
  });

  test("the work is there again after a reload, with its table and its file settings", async ({ page }) => {
    await open(page, "/generator/");
    await tab(page, "orders").click();
    await page.getByRole("spinbutton", { name: "Rows", exact: true }).fill("321");
    await page.getByRole("combobox", { name: "Format" }).selectOption({ label: "SQL" });
    await expect(tab(page, "orders")).toContainText("321");
    // At once: the last change counts too.
    await page.reload();
    await expect(tab(page, "orders")).toContainText("321");
    await expect(tab(page, "orders")).toHaveAttribute("aria-pressed", "true");
    await expect(download(page)).toHaveText("Download SQL");
    await expect(page.getByText("Saved on this device")).toBeVisible();
  });

  test("it says saved only once it is, and what was undone does not come back", async ({ page }) => {
    /** The number of rows of the first table, as this browser keeps it. */
    const kept = () =>
      page.evaluate(
        () =>
          new Promise<number | null>((resolve) => {
            const opening = indexedDB.open("loadout");
            opening.onsuccess = () => {
              const asked = opening.result.transaction("drafts").objectStore("drafts").getAll();
              asked.onsuccess = () => {
                opening.result.close();
                resolve((asked.result as { value: { schema?: { tables: { rows: number }[] } } }[]).find((one) => one.value?.schema)?.value.schema?.tables[0].rows ?? null);
              };
            };
          }),
      );
    await open(page, "/generator/");
    const state = page.locator(".work-state");
    await expect(state).toHaveText("An example to change as you like");
    // Within the first second, when the kit says nothing yet about a change that waits.
    await page.getByRole("spinbutton", { name: "Rows", exact: true }).fill("321");
    await expect(state).toHaveText("Saved on this device");
    expect(await kept()).toBe(321);
    await undo(page).click();
    await expect(tab(page, "customers")).toContainText("200");
    await expect(state).toHaveText("Saved on this device");
    expect(await kept()).toBe(200);
    await page.reload();
    await expect(state).toHaveText("Saved on this device");
    await expect(tab(page, "customers")).toContainText("200");
  });

  test("what the version before kept opens, and stays as it was", async ({ page }) => {
    const problems = watch(page);
    const work = JSON.stringify(OLD_WORK);
    const list = JSON.stringify(OLD_SAVED);
    await page.addInitScript(
      ([one, two]) => {
        if (sessionStorage.getItem("begun")) return;
        sessionStorage.setItem("begun", "1");
        localStorage.setItem("seedmill:work:v1", one);
        localStorage.setItem("seedmill:saved:v1", two);
      },
      [work, list],
    );
    await open(page, "/generator/");
    await expect(tab(page, "bestellungen")).toHaveAttribute("aria-pressed", "true");
    await expect(tab(page, "kunden")).toContainText("40");
    expect(await heads(page)).toEqual(["id", "kunden_id", "preis", "menge", "summe"]);
    await expect(page.getByRole("textbox", { name: "Seed", exact: true })).toHaveValue("old seed");
    await expect(download(page)).toHaveText("Download JSON");
    // The same seed grows the same rows as before. These are the numbers of the old version.
    const file = await saved(page, () => download(page).click());
    const rows = file.text.trimEnd().split("\n").map((line) => JSON.parse(line) as Record<string, number>);
    expect(rows).toHaveLength(90);
    for (const row of rows) expect(row.summe).toBeCloseTo(row.preis * row.menge, 2);
    await page.getByRole("button", { name: "Open", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Alte Kunden/ }).click();
    await expect(toast(page, "Opened “Alte Kunden”")).toBeVisible();
    await expect(tab(page, "kunden")).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => [localStorage.getItem("seedmill:work:v1"), localStorage.getItem("seedmill:saved:v1")])).toEqual([work, list]);
    expect(problems).toEqual([]);
  });

  test("a link opens the same garden elsewhere, and the way back is one step", async ({ page, browser }) => {
    await plant(page, "stations");
    await expect(toast(page, /Opened .*Weather stations/)).toBeVisible();
    expect(new URL(page.url()).search).toBe("");
    const names = await heads(page);
    const first = await rowOf(page, 1);
    await page.getByRole("button", { name: "Save or share" }).click();
    const front = page.getByRole("dialog", { name: "Save or share" });
    const link = await front.getByRole("textbox", { name: "Link to this schema" }).inputValue();
    expect(link).toMatch(/\/generator\/\?look=new#s=2\./);
    await picture(page, "generator-share");
    const other = await browser.newPage();
    await open(other, link.slice(new URL(link).origin.length));
    await expect.poll(() => heads(other)).toEqual(names);
    expect(await rowOf(other, 1)).toEqual(first);
    expect(new URL(other.url()).hash).toBe("");
    // Another one, typed into the address of the open page.
    await other.evaluate((hash) => {
      window.location.hash = hash;
    }, "s=1.broken");
    await expect(toast(other, "The schema in this link is damaged or incomplete.")).toBeVisible();
    await expect.poll(() => heads(other)).toEqual(names);
    await other.close();
  });

  test("schemas are saved under a name, opened, deleted and brought back", async ({ page }) => {
    await plant(page, "school");
    await page.getByRole("button", { name: "Save or share" }).click();
    await page.getByRole("textbox", { name: "Save the current schema as" }).fill("Grundschule „Nord“ 2026");
    await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
    await expect(toast(page, /Saved .*Nord.* in this browser/)).toBeVisible();
    await plant(page, "users");
    // Another one saved over it by mistake: one step brings the older one back.
    await page.getByRole("button", { name: "Save or share" }).click();
    await page.getByRole("textbox", { name: "Save the current schema as" }).fill("grundschule „nord“ 2026");
    await expect(page.getByText("There is a schema with this name already.")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
    await page.locator(".k-toast").filter({ hasText: "Updated" }).getByRole("button", { name: "Undo" }).last().click();
    await page.getByRole("button", { name: "Open", exact: true }).click();
    const front = page.getByRole("dialog", { name: "Open a garden" });
    await picture(page, "generator-open");
    await front.getByRole("button", { name: /Delete saved schema/ }).click();
    await expect(front.getByRole("button", { name: /^Grundschule/ })).toHaveCount(0);
    await page.locator(".k-toast").filter({ hasText: "Deleted" }).getByRole("button", { name: "Undo" }).last().click();
    await front.getByRole("button", { name: /^Grundschule/ }).click();
    await expect(tab(page, "pupils")).toBeVisible();
    await undo(page).click();
    await expect(tab(page, "users")).toBeVisible();
    // A file of one's own goes the same way.
    await page.getByRole("button", { name: "Save or share" }).click();
    const file = await saved(page, () => page.getByRole("button", { name: "Download JSON" }).last().click());
    expect(file.name).toBe("users.seedmill.json");
    await page.keyboard.press("Escape");
    await plant(page, "clinic");
    await page.getByRole("button", { name: "Open", exact: true }).click();
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Open a file" }).click()]);
    await chooser.setFiles({ name: file.name, mimeType: "application/json", buffer: Buffer.from(file.bytes) });
    await expect(toast(page, /Opened .*users\.seedmill\.json/)).toBeVisible();
    await expect(tab(page, "users")).toBeVisible();
  });

  test("a pasted schema becomes tables with real keys between them", async ({ page }) => {
    const problems = watch(page);
    await open(page, "/generator/");
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, "CREATE TABLE growers (\n  id SERIAL PRIMARY KEY,\n  full_name VARCHAR(80) NOT NULL,\n  email TEXT UNIQUE\n);\nCREATE TABLE parcels (\n  id UUID PRIMARY KEY,\n  grower_id INT NOT NULL REFERENCES growers (id),\n  crop TEXT CHECK (crop IN ('kale', 'leek')),\n  weight_kg DECIMAL(6,2)\n);");
    const front = page.getByRole("dialog", { name: "Read a schema" });
    // The reading stands there without another key being pressed.
    await expect(front.getByRole("button", { name: "Grow these tables" })).toBeVisible();
    await expect(front.getByText("grower_id", { exact: true })).toBeVisible();
    await picture(page, "generator-read");
    await front.getByRole("button", { name: "Grow these tables" }).click();
    await expect(tab(page, "growers")).toBeVisible();
    await tab(page, "parcels").click();
    expect(await heads(page)).toEqual(["id", "grower_id", "crop", "weight_kg"]);
    const crops = new Set((await Promise.all([1, 2, 3, 4, 5, 6].map((row) => rowOf(page, row)))).map((row) => row[2]));
    for (const crop of crops) expect(["kale", "leek"]).toContain(crop);
    // From a key to the row it leads to.
    await grid(page).locator('[data-row="2"][data-column="1"]').click();
    const key = (await rowOf(page, 3))[1];
    await page.getByRole("button", { name: /Go to its row in .*growers/ }).click();
    await expect(tab(page, "growers")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".strip-value")).toContainText(`id ${key.replace(",", "")}`);
    await undo(page).click();
    await expect(tab(page, "customers")).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("a JSON Schema is taken for a definition, and the file keeps to it", async ({ page }) => {
    const problems = watch(page);
    await open(page, "/generator/");
    await page.evaluate(
      (text) => {
        const data = new DataTransfer();
        data.setData("text/plain", text);
        document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      },
      JSON.stringify({ $schema: "https://json-schema.org/draft/2020-12/schema", title: "account", type: "object", required: ["code", "seats", "contact"], properties: { code: { type: "string", pattern: "^AC-[0-9]{4}$" }, seats: { type: "integer", minimum: 5, maximum: 50, multipleOf: 5 }, contact: { type: "string", format: "email" }, town: { type: "string", maxLength: 40 }, pointer: { type: "string", format: "json-pointer" } } }),
    );
    const front = page.getByRole("dialog", { name: "Read a schema" });
    await expect(front.getByText("These columns do not follow every rule of the definition: account.pointer.")).toBeVisible();
    await expect(front.getByText("tick “Leave blanks out” under File")).toBeVisible();
    await front.getByRole("button", { name: "Grow these tables" }).click();
    await expect(tab(page, "account")).toBeVisible();
    await show(page, "File");
    await side(page).getByRole("radio", { name: /^JSON/ }).check({ force: true });
    await side(page).getByRole("checkbox", { name: "Leave blanks out" }).check();
    const rows = JSON.parse((await saved(page, () => download(page).click())).text) as Record<string, unknown>[];
    expect(rows).toHaveLength(100);
    expect(rows.filter((row) => !/^AC-[0-9]{4}$/.test(String(row.code)) || Number(row.seats) % 5 || Number(row.seats) < 5 || Number(row.seats) > 50 || !/^\S+@\S+$/.test(String(row.contact)) || Object.values(row).includes(null))).toEqual([]);
    // What may be missing is missing in some rows, and not in all.
    expect(new Set(rows.map((row) => "town" in row))).toEqual(new Set([true, false]));
    expect(problems).toEqual([]);
  });

  test("tables are linked, and the numbers on the plan are the numbers in the file", async ({ page }) => {
    await plant(page, "users");
    await page.getByRole("button", { name: "Add table" }).first().click();
    await page.getByRole("textbox", { name: "Table name" }).fill("notes");
    await show(page, "Relations");
    await side(page).getByRole("combobox", { name: "Rows of" }).selectOption({ label: "notes" });
    await side(page).getByRole("combobox", { name: "Belong to a row of" }).selectOption({ label: "users" });
    await side(page).getByRole("button", { name: "Link them" }).click();
    await expect(side(page).getByRole("heading", { name: "user_id" })).toBeVisible();
    await expect(side(page).getByText(/All .* keys lead to a row that exists/)).toBeVisible();
    await side(page).getByRole("radio", { name: /^One each/ }).check();
    await expect(side(page).getByText(/At most|None|none/).first()).toBeVisible();
    await undo(page).click();
    await expect(side(page).getByRole("radio", { name: /^Even/ })).toBeChecked();
    await plant(page, "shop");
    await show(page, "Relations");
    await page.getByRole("region", { name: "orders", exact: true }).getByRole("button", { name: "customer_id" }).click();
    await expect(side(page).locator(".report")).not.toHaveAttribute("data-stale", "");
    await picture(page, "generator-relations");
    const told = await side(page).locator(".report").innerText();
    await show(page, "Table");
    await tab(page, "orders").click();
    const rows = readCsvText((await saved(page, () => download(page).click())).text);
    const at = rows[0].indexOf("customer_id");
    const counts = new Map<string, number>();
    for (const row of rows.slice(1)) if (row[at]) counts.set(row[at], (counts.get(row[at]) ?? 0) + 1);
    const keys = [...counts.values()].reduce((sum, count) => sum + count, 0);
    expect(told).toContain(`All ${keys} keys lead to a row that exists.`);
    const none = 200 - counts.size;
    expect(told).toContain(none ? `${none} of 200 rows of customers ha` : "Every row of customers has at least one.");
  });

  test("weeds are planted, listed, and stand in the file where the answer key says", async ({ page }) => {
    await open(page, "/generator/");
    await show(page, "Weeds");
    await side(page).getByRole("button", { name: "Plant a few" }).click();
    await expect(side(page).getByRole("heading", { name: /weeds planted here/ })).toBeVisible();
    await side(page).locator(".weed-list button").first().click();
    await expect(page.locator(".strip-weed").first()).toBeVisible();
    await picture(page, "generator-weeds");
    const answers = readCsvText((await saved(page, () => side(page).getByRole("button", { name: "Download the answer key" }).click())).text);
    const told = Number(((await side(page).getByRole("heading", { name: /weeds planted here/ }).innerText()).match(/[\d,]+/) ?? ["0"])[0].replace(",", ""));
    const mine = answers.slice(1).filter((row) => row[0] === "customers");
    expect(mine).toHaveLength(told);
    const file = readCsvText((await saved(page, () => download(page).click())).text);
    const head = answers[0];
    const missing = mine.find((row) => row[head.indexOf("weed")] === "missing");
    expect(missing).toBeDefined();
    if (missing) expect(file[Number(missing[head.indexOf("row")])][file[0].indexOf(missing[head.indexOf("column")])]).toBe("");
    await side(page).getByRole("button", { name: "Pull them all out" }).click();
    await expect(page.locator(".crop-cell[data-weed]")).toHaveCount(0);
  });

  test("a mistake is named, blocks the file, and can be found from the foot of the page", async ({ page }) => {
    await plant(page, "orders");
    // Seven columns to the right: a long table has to be moved there first.
    await grid(page).focus();
    await page.keyboard.press("ArrowRight");
    for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowRight");
    await expect(page.locator(".strip-value")).toContainText("total");
    await packet(page, "total").click();
    const formula = side(page).getByRole("textbox", { name: "Formula" });
    await formula.fill("quantity * prise");
    await expect(side(page).getByText('There is no field called "prise".')).toBeVisible();
    await expect(download(page)).toBeDisabled();
    await picture(page, "generator-problem");
    await tab(page, "orders").click();
    await page.getByRole("textbox", { name: "Table name" }).fill("");
    await expect(page.getByText("Give the table a name.")).toBeVisible();
    await page.getByRole("textbox", { name: "Table name" }).fill("orders");
    await page.getByRole("button", { name: "Show it" }).click();
    await expect(side(page).getByRole("textbox", { name: "Formula" })).toHaveValue("quantity * prise");
    await formula.fill("quantity * unit_price");
    await expect(download(page)).toBeEnabled();
  });

  test("a key whose table is gone leads to the setting that has to change", async ({ page }) => {
    await open(page, "/generator/");
    await page.getByRole("button", { name: "Delete table" }).first().click();
    await page.getByRole("button", { name: "Show it" }).click();
    const target = side(page).getByRole("combobox", { name: "Refers to" });
    await expect(target).toBeFocused();
    await expect(target).toHaveAttribute("aria-invalid", "true");
    await expect(target).toHaveAccessibleDescription(/There is no table called "customers"/);
    // The name of the field is all right.
    await expect(side(page).getByRole("textbox", { name: "Field name" })).not.toHaveAttribute("aria-invalid", "true");
    await target.selectOption("products");
    await expect(download(page)).toBeEnabled();
  });

  test("two tabs with different work keep both of them", async ({ page }) => {
    const rows = (one: Page) => one.getByRole("spinbutton", { name: "Rows", exact: true });
    await open(page, "/generator/");
    const other = await page.context().newPage();
    await open(other, "/generator/");
    // What happens in the first second counts as the work of the page, not of a person.
    await other.waitForTimeout(1200);
    await rows(page).fill("111");
    await expect(page.getByText("Saved on this device")).toBeVisible();
    await rows(other).fill("222");
    await expect(other.getByText("Saved on this device")).toBeVisible();
    await other.close();
    await page.reload();
    await expect(tab(page, "customers")).toContainText("222");
    await page.getByRole("button", { name: "Show the other one" }).click();
    await expect(tab(page, "customers")).toContainText("111");
  });

  test("a file with nothing in it is called empty", async ({ page }) => {
    await open(page, "/generator/");
    await page.locator('.work input[type="file"]').setInputFiles({ name: "nothing.sql", mimeType: "application/sql", buffer: Buffer.from("") });
    await expect(page.getByRole("dialog", { name: "Read a schema" }).getByText("nothing.sql is empty.")).toBeVisible();
  });

  test("the table is read and its columns are moved with the keyboard", async ({ page }) => {
    await open(page, "/generator/");
    await grid(page).focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".strip-value")).toContainText("name");
    await page.keyboard.press("Control+End");
    await expect(page.locator('[role="gridcell"][aria-selected="true"]')).toHaveAttribute("data-row", "199");
    await page.keyboard.press("Control+Home");
    await expect(page.locator('[role="gridcell"][aria-selected="true"]')).toHaveAttribute("data-row", "0");
    const before = await heads(page);
    await page.getByRole("button", { name: `Reorder ${before[1]}` }).or(page.getByRole("button", { name: /Reorder .*name/ })).first().focus();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => heads(page)).toEqual([before[1], before[0], ...before.slice(2)]);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => heads(page)).toEqual(before);
    // The keys of the page.
    await page.keyboard.press("Alt+3");
    await expect(view(page, "Weeds")).toBeChecked();
    await page.keyboard.press("Alt+1");
    await expect(view(page, "Table")).toBeChecked();
    const file = await saved(page, () => page.keyboard.press("Control+s"));
    expect(file.name).toBe("customers.csv");
  });

  test("a hundred thousand rows are made while the page still answers", async ({ page }) => {
    await plant(page, "users");
    await page.getByRole("button", { name: "100k" }).click();
    await expect(page.locator(".bar-size")).toContainText("100,000 rows");
    // Too many for the clipboard: the button says so instead of doing nothing.
    await page.locator(".harvest-bar").getByRole("button", { name: "Copy" }).press("Enter");
    await expect(toast(page, "Copy works up to 5,000 rows")).toBeVisible();
    await page.evaluate(() => {
      const gaps: number[] = [];
      let last = performance.now();
      const beat = () => {
        const now = performance.now();
        gaps.push(now - last);
        last = now;
        requestAnimationFrame(beat);
      };
      requestAnimationFrame(beat);
      (window as unknown as { gaps: number[] }).gaps = gaps;
    });
    const file = await saved(page, () => download(page).click());
    const longest = await page.evaluate(() => Math.max(...(window as unknown as { gaps: number[] }).gaps));
    expect(longest).toBeLessThan(600);
    expect(file.text.split("\n").length).toBe(100_002);
    // The last row of the file is the last row of the table.
    await page.locator(".strip").getByRole("spinbutton").first().fill("100000");
    await expect(page.locator('[aria-rowindex="100001"]')).toBeVisible();
    const last = readCsvText(file.text.slice(file.text.lastIndexOf("\n", file.text.length - 2) + 1))[0];
    const seen = await rowOf(page, 100_000);
    expect(last.slice(0, seen.length)).toEqual(seen);
  });

  test("a long export can be stopped, and nothing is left of it", async ({ page }) => {
    await plant(page, "users");
    await page.getByRole("spinbutton", { name: "Rows", exact: true }).fill("5000000");
    await download(page).click();
    await expect(page.getByRole("progressbar")).toBeVisible();
    await page.locator(".harvest-bar").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Export cancelled. Nothing was saved.")).toBeVisible();
    await expect(download(page)).toBeEnabled();
  });
});

test.describe("a second click", () => {
  test("on Download makes no second file, and does not stop the one that is being made", async ({ page }) => {
    const files: string[] = [];
    page.on("download", (one) => files.push(one.suggestedFilename()));
    await plant(page, "shop");
    // Where "Cancel" used to appear: at the end of the button.
    await twice(page, download(page), 0.85);
    await expect(page.locator(".bar-size")).toContainText("200 rows");
    await expect(page.locator(".bar-size")).toContainText("Downloaded customers.csv");
    await page.waitForTimeout(600);
    expect(files).toEqual(["customers.csv"]);
    // The number is typed, and the first of the two clicks takes the focus out of its field.
    await page.getByRole("spinbutton", { name: "Rows", exact: true }).fill("400000");
    await twice(page, download(page), 0.85);
    await expect(page.locator(".bar-size")).toContainText("Downloaded customers.csv: 400,000 rows", { timeout: 40_000 });
    await expect.poll(() => files.length).toBe(2);
  });

  test("deletes and doubles one thing only, and a key that is held down as well", async ({ page }) => {
    await plant(page, "shop");
    await expect.poll(() => heads(page)).toEqual(["id", "name", "email", "city", "postal_code", "joined_on"]);
    const act = (name: string) => side(page).getByRole("button", { name, exact: true });
    await twice(page, act("Delete"));
    await expect(toast(page, /Deleted .*name/)).toBeVisible();
    expect(await heads(page)).toEqual(["id", "email", "city", "postal_code", "joined_on"]);
    await twice(page, act("Duplicate"));
    // Only the columns in sight are on the page, and there is one more now.
    await expect.poll(async () => (await heads(page)).slice(0, 4)).toEqual(["id", "email", "email_2", "city"]);
    await act("Delete").focus();
    for (let i = 0; i < 5; i += 1) await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await expect.poll(() => heads(page)).toEqual(["id", "email", "city", "postal_code", "joined_on"]);

    await twice(page, page.getByRole("button", { name: "Duplicate the table" }));
    await expect(page.getByRole("group", { name: "Tables" }).getByRole("button")).toHaveCount(6);
    await twice(page, page.getByRole("button", { name: "Delete table" }));
    await expect(page.getByRole("group", { name: "Tables" }).getByRole("button")).toHaveCount(5);
  });

  test("counts where every press counts, and the packet that is moved stays the same", async ({ page }) => {
    await plant(page, "shop");
    // Nobody has picked a column yet: the packet that lies turned round is the one of the second column.
    const right = side(page).getByRole("button", { name: "Move name to the right" });
    await twice(page, right);
    await expect.poll(() => heads(page)).toEqual(["id", "email", "city", "name", "postal_code", "joined_on"]);
    await right.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => heads(page)).toEqual(["id", "email", "city", "postal_code", "name", "joined_on"]);
    await expect(right).toBeFocused();
    await twice(page, undo(page));
    await expect.poll(() => heads(page)).toEqual(["id", "email", "name", "city", "postal_code", "joined_on"]);
    await expect(side(page).getByLabel("Field name")).toHaveValue("name");
  });

  test("leaves a menu open", async ({ page }) => {
    await plant(page, "shop");
    const opened = page.locator(".flyout, .k-menu").filter({ visible: true });
    for (const name of ["Change theme", "Send to…"]) {
      await twice(page, page.getByRole("button", { name, exact: true }));
      await expect(opened, name).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(opened, name).toHaveCount(0);
    }
  });

  test("turns the wheel twice, and leaves a packet in the bed", async ({ page }) => {
    await open(page, "/");
    const wheel = page.getByRole("slider", { name: "Rows" });
    await expect(wheel).toHaveAttribute("aria-valuenow", "1000");
    await twice(page, page.getByRole("button", { name: "Turn the wheel once" }));
    await expect(wheel).toHaveAttribute("aria-valuenow", "3000");
    const last = page.locator(".rack").getByRole("button", { name: /^Last name/ });
    await twice(page, last);
    await expect(last).toHaveAttribute("aria-pressed", "true");
    const pulls = page.getByRole("button", { name: /^Pull out / });
    await expect(pulls).toHaveCount(6);
    await twice(page, page.getByRole("button", { name: "Pull out Email" }));
    await expect(pulls).toHaveCount(5);
  });
});

test("the focus stays in the bar while a file is made and after it", async ({ page }) => {
  await plant(page, "shop");
  await download(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".bar-size")).toContainText("Downloaded customers.csv");
  await expect(download(page)).toBeFocused();
  await page.getByRole("spinbutton", { name: "Rows", exact: true }).fill("5000000");
  await download(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expect(download(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator(".harvest-bar").getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Export cancelled. Nothing was saved.")).toBeVisible();
  await expect(download(page)).toBeFocused();
});

test.describe("on a phone", () => {
  test.use({ viewport: sizes.phone, hasTouch: true, isMobile: true });

  const inSight = async (page: Page, what: Locator) => {
    await expect(what).toBeVisible();
    const box = await what.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= sizes.phone.width).toBeTruthy();
  };

  test("a packet is turned round, changed, and the file is saved", async ({ page }) => {
    const problems = watch(page);
    await open(page, "/generator/");
    await settle(page);
    await packet(page, "name").tap();
    const sheet = page.getByRole("dialog", { name: "Back of the packet" });
    await expect(sheet.getByRole("textbox", { name: "Field name" })).toHaveValue("name");
    await picture(page, "phone-packet");
    await sheet.getByRole("textbox", { name: "Field name" }).fill("full_name");
    await sheet.getByRole("button", { name: "Close" }).tap();
    await expect(packet(page, "full_name")).toBeVisible();
    await page.getByRole("button", { name: "Table and seed" }).tap();
    const settings = page.getByRole("dialog", { name: "Table and seed" });
    await settings.getByRole("spinbutton", { name: "Rows", exact: true }).fill("77");
    await picture(page, "phone-settings");
    await settings.getByRole("button", { name: "Close" }).tap();
    const file = await saved(page, () => download(page).tap());
    const rows = readCsvText(file.text);
    expect(rows).toHaveLength(78);
    expect(rows[0][1]).toBe("full_name");
    expect(problems).toEqual([]);
  });

  test("a cell that is tapped shows its whole value above the bar, and every view its settings", async ({ page }) => {
    await open(page, "/generator/");
    await grid(page).locator('[data-row="4"][data-column="1"]').tap();
    const strip = page.locator(".strip");
    await expect(strip.locator(".strip-value")).toContainText(`name ${(await rowOf(page, 5))[1]}`);
    const bar = await page.locator(".harvest-bar").boundingBox();
    const told = await strip.boundingBox();
    if (!bar || !told) throw new Error("nothing to measure");
    expect(told.y + told.height).toBeLessThanOrEqual(bar.y + 1);
    for (const name of ["Weeds", "Relations"]) {
      await show(page, name);
      const head = await side(page).getByRole("heading").first().boundingBox();
      if (!head) throw new Error(name);
      expect(head.y + head.height, name).toBeLessThan(bar.y);
    }
  });

  test("in languages with long words no word is torn apart in a window", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 360, height: 800 });
    for (const lang of ["de", "pl", "ru"]) {
      await open(page, `/generator/?lang=${lang}`);
      await calm(page);
      for (const [name, button] of [["Table and seed", ".work-set"], ["Add a field", ".work-table > .btn:not(.work-set)"]]) {
        await page.locator(button).filter({ visible: true }).first().tap();
        await expect(page.locator("dialog[open]")).toBeVisible();
        await calm(page);
        expect(await torn(page), `${name}, ${lang}`).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(page.locator("dialog[open]")).toHaveCount(0);
      }
    }
  });

  test("every view fits the screen", async ({ page }) => {
    await plant(page, "shop");
    // The message that names the opened garden goes by itself.
    await expect(page.locator(".k-toast")).toHaveCount(0, { timeout: 15_000 });
    for (const name of ["Relations", "Weeds", "File", "Table"]) {
      await show(page, name);
      await page.waitForTimeout(500);
      // The checks move everything about, so the picture comes first.
      await picture(page, `phone-${name.toLowerCase()}`, name !== "Table");
      expect(await overflow(page), name).toEqual([]);
      expect(await covered(page), name).toEqual([]);
      await inSight(page, download(page));
      await open(page, "/generator/");
    }
    await page.getByRole("button", { name: "Add a field" }).first().tap();
    await picture(page, "phone-types");
  });
});

test.describe("in other languages", () => {
  test("packets, wheel and rows keep their shape on the home page", async ({ page }) => {
    test.setTimeout(90_000);
    const problems = watch(page);
    for (const [lang, width] of [["en", 1280], ["de", 1280], ["ja", 1280], ["ar", 1280], ["de", 375], ["ar", 375]] as const) {
      await page.setViewportSize({ width, height: 860 });
      await open(page, `/?lang=${lang}`);
      await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
      const seen = await page.evaluate((wording) => {
        const widths = [...document.querySelectorAll(".rack .packet")].map((one) => one.getBoundingClientRect().width);
        const line = document.querySelector<HTMLElement>(".wheel-size");
        const hub = document.querySelector(".wheel-hub")?.getBoundingClientRect();
        const rows = document.querySelector<HTMLElement>(".bed-rows");
        const code = document.querySelector("textarea.code");
        if (!line || !hub || !rows || !code) return null;
        line.textContent = wording;
        const range = document.createRange();
        range.selectNodeContents(line);
        const middle = { x: hub.left + hub.width / 2, y: hub.top + hub.height / 2 };
        const corners = [...range.getClientRects()].flatMap((box) => [box.left, box.right].flatMap((x) => [box.top + 3, box.bottom - 3].map((y) => Math.hypot(x - middle.x, y - middle.y))));
        return {
          packets: widths.length,
          narrowest: Math.round(Math.min(...widths)),
          spare: Math.round(hub.width / 2 - Math.max(...corners)),
          hidden: rows.scrollWidth - rows.clientWidth,
          code: getComputedStyle(code).fontFamily.includes("monospace"),
          counts: [...document.querySelectorAll(".gardens .numbers")].map((one) => one.textContent),
        };
        // As long as a translator may need it.
      }, lang === "ar" ? "65.8 كيلوبايت بتنسيق CSV" : "65,8 КБ в формате CSV");
      const where = `${lang}, ${width} px`;
      expect(seen?.packets, where).toBeGreaterThan(40);
      expect(seen?.narrowest, where).toBeGreaterThanOrEqual(width > 640 ? 140 : 126);
      expect(seen?.spare, where).toBeGreaterThan(0);
      expect(seen?.code, where).toBe(true);
      expect(seen?.counts, where).toContain(lang === "de" ? "1.500" : "1,500");
      // On a small laptop the last tag was cut off.
      if (width === 1280) expect(seen?.hidden, where).toBeLessThanOrEqual(0);
    }
    expect(problems).toEqual([]);
  });
  test("where a page runs from right to left, sliders and fields turn round with it", async ({ page }) => {
    await open(page, "/generator/?lang=ar");
    await page.waitForFunction(() => document.documentElement.dir === "rtl");
    // The seed has a line on its outer side and none towards the die.
    const seed = page.locator(".seed-field .field");
    expect((await page.locator(".seed-field .icon-button").boundingBox())?.x).toBeLessThan((await seed.boundingBox())?.x ?? 0);
    expect(await seed.evaluate((one) => [getComputedStyle(one).borderLeftWidth, getComputedStyle(one).borderRightWidth])).toEqual(["0px", "1px"]);
    // The table itself runs from left to right: the arrow to the right stands on the right, points there, and moves the column there.
    const moves = page.locator(".back-move button");
    expect((await moves.nth(0).boundingBox())?.x).toBeLessThan((await moves.nth(1).boundingBox())?.x ?? 0);
    expect(await moves.nth(1).locator("svg").evaluate((one) => getComputedStyle(one).scale)).toBe("none");
    const before = await heads(page);
    await moves.nth(1).click();
    await expect.poll(async () => (await heads(page)).slice(1, 3)).toEqual([before[2], before[1]]);
    await page.locator(".views").getByRole("radio").nth(2).check({ force: true });
    const slider = page.locator(".amount").getByRole("slider").first();
    const box = await slider.boundingBox();
    if (!box) throw new Error("no slider");
    // A press a fifth from the right is a fifth of the way, and the filled part lies on that side.
    await slider.click({ position: { x: box.width * 0.8, y: box.height / 2 } });
    const share = await slider.evaluate((one: HTMLInputElement) => Number(one.value) / Number(one.max));
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.3);
    expect(await slider.evaluate((one) => getComputedStyle(one).backgroundImage)).toContain("to left");
    await picture(page, "generator-weeds-ar");
  });
  test("on small laptops the bar keeps its words and its button, and the table some rows", async ({ page }) => {
    for (const lang of ["en", "de", "ru"]) {
      await page.setViewportSize({ width: 1366, height: 768 });
      await open(page, `/generator/?lang=${lang}`);
      await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
      await expect(grid(page)).toBeVisible();
      for (const width of [861, 912, 1024, 1100, 1180, 1280, 1366]) {
        await page.setViewportSize({ width, height: 768 });
        await page.waitForTimeout(250);
        const seen = await page.evaluate(() => {
          const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
          const top = box(".crop-heads").bottom - 2;
          const end = box(".strip").top + 2;
          return {
            wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            words: Math.round(box(".bar-size").width),
            below: Math.round(window.innerHeight - box(".bar-do .btn.main").bottom),
            under: Math.round(window.innerHeight - box(".harvest-bar").bottom),
            rows: [...document.querySelectorAll(".crop [aria-rowindex]")].map((one) => one.getBoundingClientRect()).filter((one) => one.top >= top && one.bottom <= end).length,
          };
        });
        const where = `${lang}, ${width} px: ${JSON.stringify(seen)}`;
        expect(seen.wide, where).toBeLessThanOrEqual(0);
        expect(seen.words, where).toBeGreaterThanOrEqual(115);
        expect(seen.below, where).toBeGreaterThanOrEqual(0);
        // The bar ends where the window ends: a strip of the foot of the page below it took two rows from the table.
        expect(seen.under, where).toBeLessThanOrEqual(1);
        expect(seen.rows, where).toBeGreaterThanOrEqual(width < 1180 ? 5 : 3);
      }
    }
  });
  test("a number can be typed in the digits of the page", async ({ page }) => {
    await open(page, "/generator/?lang=bn");
    await page.waitForFunction(() => document.documentElement.lang === "bn");
    const rows = page.locator(".work-table").getByRole("spinbutton").first();
    await expect(rows).toHaveValue("২০০");
    await rows.fill("১২৫০");
    await rows.press("Enter");
    await expect(rows).toHaveAttribute("aria-valuenow", "1250");
    await rows.blur();
    await expect(rows).toHaveValue("১,২৫০");
    expect(await grid(page).getAttribute("aria-rowcount")).toBe("1251");
  });
});

test.describe("in the dark", () => {
  test.use({ colorScheme: "dark" });
  test("the other views hold too", async ({ page }) => {
    await plant(page, "shop");
    await show(page, "Relations");
    await page.getByRole("region", { name: "order_lines" }).getByRole("button", { name: "order_id" }).click();
    await expect(side(page).locator(".report")).toBeVisible();
    await picture(page, "generator-relations-dark");
    await show(page, "Weeds");
    await side(page).getByRole("button", { name: "Plant a few" }).click();
    await page.waitForTimeout(600);
    await picture(page, "generator-weeds-dark");
    await show(page, "File");
    await page.waitForTimeout(600);
    await picture(page, "generator-file-dark");
  });
});
