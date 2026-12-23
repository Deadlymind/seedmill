// Work that people begin in one design and look for in the other. Runs with both designs behind the real web server.
import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { cookie, type Design, listen, open, press, shows, stored } from "./both/steps";

// Both designs give the same name to these fields.
const tableName = (page: Page) => page.getByRole("textbox", { name: "Table name" }).first();
const seed = (page: Page) => page.getByRole("textbox", { name: "Seed", exact: true });
const rows = (page: Page) => page.getByRole("textbox", { name: /^Rows/ }).or(page.getByRole("spinbutton", { name: /^Rows/ })).first();
/** The classic design writes its open work a moment after the last change. */
const written = (page: Page) => page.waitForTimeout(700);
const message = (page: Page, text: string | RegExp) => page.locator("[data-kit]").getByText(text).first();

/** The names of the columns of the open table, from left to right. */
const columns = (page: Page, design: Design): Promise<string[]> =>
  design === "new"
    ? page.getByRole("grid").locator(".crop-name").allInnerTexts()
    : page.getByRole("list", { name: "Fields" }).getByRole("textbox", { name: /^Name of field/ }).evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value));
const tables = async (page: Page, design: Design): Promise<string[]> => {
  const all = design === "new" ? page.getByRole("group", { name: "Tables" }).getByRole("button") : page.getByRole("tablist", { name: "Tables" }).getByRole("tab");
  return (await all.locator("bdi, [data-user-content]").allInnerTexts()).map((one) => one.trim());
};
async function type(page: Page, field: ReturnType<typeof tableName>, value: string): Promise<void> {
  await field.fill(value);
  await field.press("Tab");
}
async function templateThere(page: Page, name: string | RegExp): Promise<void> {
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function saveThere(page: Page, name: string, template: string | RegExp): Promise<void> {
  await open(page, "/generator/", "classic");
  await templateThere(page, template);
  await page.getByRole("button", { name: "Save / open" }).click();
  const front = page.getByRole("dialog");
  await front.getByRole("textbox", { name: "Save the current schema as" }).fill(name);
  await front.getByRole("button", { name: "Save", exact: true }).click();
  await expect(front.getByRole("button", { name: new RegExp(`^Delete saved schema .*${name}`) })).toBeVisible();
  await written(page);
}
/** The names in the list of the new design, from top to bottom. */
async function listed(page: Page): Promise<string[]> {
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const front = page.getByRole("dialog", { name: "Open a garden" });
  await expect(front).toBeVisible();
  const names = await front.locator(".open-saved strong").allInnerTexts();
  await page.keyboard.press("Escape");
  await expect(front).toHaveCount(0);
  return names;
}
async function harvest(page: Page): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download CSV", exact: true }).click()]);
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

test("schemas saved in the classic design are there in the new one, and stay in both", async ({ page }) => {
  const faults = listen(page);
  const classic = async () => (await stored(page))["local seedmill:saved:v1"];
  await saveThere(page, "Shop people", /^Users Accounts/);
  await saveThere(page, "Two tables", /^Users \+ orders/i);
  const first = await classic();

  await open(page, "/generator/", "new");
  expect(await listed(page)).toEqual(["Two tables", "Shop people"]);
  await page.getByRole("button", { name: "Save or share" }).click();
  await page.getByRole("textbox", { name: "Save the current schema as" }).fill("Mine");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  expect(await listed(page)).toEqual(["Mine", "Two tables", "Shop people"]);
  // Deleted here, it stays over there.
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Delete saved schema .*Two tables/ }).click();
  await page.keyboard.press("Escape");
  // The classic design keeps its own list, letter by letter.
  expect(await classic()).toBe(first);

  // Later one more there: it arrives here, and nothing comes twice or comes back.
  await saveThere(page, "Sensors", /^Sensor readings/);
  await open(page, "/generator/", "new");
  expect(await listed(page)).toEqual(["Sensors", "Mine", "Shop people"]);
  await page.reload();
  expect(await listed(page)).toEqual(["Sensors", "Mine", "Shop people"]);

  // It is the whole schema, with its tables and columns.
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Shop people/ }).click();
  await expect.poll(() => tables(page, "new")).toEqual(["users"]);
  const here = await columns(page, "new");
  await open(page, "/generator/", "classic");
  await templateThere(page, /^Users Accounts/);
  expect((await columns(page, "classic")).slice(0, here.length)).toEqual(here);
  expect(faults).toEqual([]);
});

test("the open tables go along, and each design keeps its own", async ({ page }) => {
  const faults = listen(page);
  const classic = async () => (await stored(page))["local seedmill:work:v1"];
  await open(page, "/generator/", "classic");
  await templateThere(page, /^Users \+ orders/i);
  await page.getByRole("tab").nth(1).click();
  await type(page, tableName(page), "purchases");
  await type(page, seed(page), "there-1");
  await written(page);
  const first = await classic();
  expect(first).toContain("purchases");
  const names = await tables(page, "classic");

  // Nothing is open here yet, so it opens by itself, at the table that was open there.
  await open(page, "/generator/", "new");
  await expect.poll(() => tables(page, "new")).toEqual(names);
  await expect(tableName(page)).toHaveValue("purchases");
  await expect(seed(page)).toHaveValue("there-1");
  // Untouched here, it follows what happens over there.
  await open(page, "/generator/", "classic");
  await type(page, seed(page), "there-2");
  await written(page);
  await open(page, "/generator/", "new");
  await expect(seed(page)).toHaveValue("there-2");

  // Once somebody works here it is only offered, and what is open here can be brought back.
  await type(page, seed(page), "here-1");
  await written(page);
  await open(page, "/generator/", "classic");
  await expect(seed(page)).toHaveValue("there-2");
  await written(page);
  const second = await classic();
  await open(page, "/generator/", "new");
  await expect(seed(page)).toHaveValue("here-1");
  // Nothing has changed over there since, so nothing is offered.
  await written(page);
  await expect(page.getByText("You also changed this in the classic design.")).toHaveCount(0);
  expect(await classic()).toBe(second);
  await open(page, "/generator/", "classic");
  await type(page, seed(page), "there-3");
  await written(page);
  const third = await classic();
  await open(page, "/generator/", "new");
  await expect(page.getByText("You also changed this in the classic design.")).toBeVisible();
  await expect(seed(page)).toHaveValue("here-1");
  await page.getByRole("button", { name: "Open that version" }).click();
  await expect(seed(page)).toHaveValue("there-3");
  await page.locator(".work-steps").getByRole("button", { name: "Undo" }).click();
  await expect(seed(page)).toHaveValue("here-1");
  expect(await classic()).toBe(third);
  expect(faults).toEqual([]);
});

test("the same schema and seed give the same file in both designs, byte for byte", async ({ page }) => {
  const faults = listen(page);
  for (const template of [/^Users Accounts/, /^Orders/, /^Employees/]) {
    await open(page, "/generator/", "classic");
    await templateThere(page, template);
    await type(page, seed(page), "Grüße, 7 × 6 = 42");
    await type(page, rows(page), "1234");
    await written(page);
    const there = await harvest(page);
    const text = there.bytes.toString("utf8");
    expect(text.trimEnd().split("\n").length).toBeGreaterThan(1234);

    await page.getByRole("button", { name: "Share", exact: true }).click();
    const link = await page.getByRole("dialog").getByRole("textbox", { name: "Link to this schema" }).inputValue();
    // The link as the classic design makes it, opened by somebody who has chosen the new one.
    await page.goto("/privacy/?look=new-kept");
    await page.goto(`/generator/${new URL(link).hash}`);
    await shows(page, "new");
    await expect(message(page, "Opened the schema from the link")).toBeVisible();
    const here = await harvest(page);
    expect(here.name).toBe(there.name);
    expect(here.bytes.equals(there.bytes), `${here.name} is the same file`).toBe(true);
  }
  expect(faults).toEqual([]);
});

test("a shared link opens the same schema in both designs, whichever has made it", async ({ page, browser }) => {
  const faults = listen(page);
  const link = async () => {
    const address = await page.getByRole("dialog").getByRole("textbox", { name: "Link to this schema" }).inputValue();
    await page.keyboard.press("Escape");
    return address;
  };
  const same = async (where: Page, design: Design) => {
    await expect(seed(where)).toHaveValue("shared one");
    await expect.poll(() => tables(where, design)).toEqual(["people"]);
    // The link is out of the address: a reload would bring back what has been changed since.
    await expect(where).toHaveURL((address) => address.hash === "");
  };
  for (const design of ["classic", "new"] as const) {
    if (design === "classic") {
      await open(page, "/generator/", "classic");
      await templateThere(page, /^Users Accounts/);
    } else {
      await page.goto("/privacy/?look=new-kept");
      await page.goto("/generator/?template=users");
      await shows(page, "new");
      await expect.poll(() => tables(page, "new")).toEqual(["users"]);
    }
    await type(page, tableName(page), "people");
    await type(page, seed(page), "shared one");
    await page.getByRole("button", { name: design === "classic" ? "Share" : "Save or share", exact: true }).click();
    const address = await link();
    expect(new URL(address).search).toBe(design === "new" ? "?look=new" : "");
    expect(new URL(address).hash).toMatch(/^#s=1\./);

    // Somebody who has never been here sees it in the design that it was made in.
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const guest = await context.newPage();
    await guest.goto(address);
    await shows(guest, design);
    await same(guest, design);
    await context.close();

    // Somebody who uses the other design sees the same there.
    const there = design === "new" ? "classic" : "new";
    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    const second = await other.newPage();
    await second.goto(new URL(design === "new" ? "/?look=classic" : "/?look=new-kept", address).href);
    await second.goto(new URL(`/generator/${new URL(address).hash}`, address).href);
    await shows(second, there);
    await same(second, there);
    await other.close();
  }
  expect(faults).toEqual([]);
});

test("what only the new design can read opens there, whatever the browser remembers", async ({ page, browser }) => {
  const faults = listen(page);
  await page.goto("/privacy/?look=new-kept");
  await page.goto("/generator/?template=shop");
  await shows(page, "new");
  await expect.poll(() => tables(page, "new")).toEqual(["customers", "products", "orders", "order_lines"]);
  await page.getByRole("button", { name: "Save or share" }).click();
  const address = await page.getByRole("dialog").getByRole("textbox", { name: "Link to this schema" }).inputValue();
  expect(new URL(address).hash).toMatch(/^#s=2\./);

  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const guest = await context.newPage();
  const wrong = listen(guest);
  // Nobody has chosen a design, or somebody has chosen the classic one. The link has lost its "?look=new" on the way.
  for (const look of ["", "/?look=classic"]) {
    if (look) await guest.goto(new URL(look, address).href);
    await guest.goto(new URL(`/generator/${new URL(address).hash}`, address).href);
    await shows(guest, "new");
    await expect.poll(() => tables(guest, "new")).toEqual(["customers", "products", "orders", "order_lines"]);
  }
  await guest.goto(new URL("/generator/?template=clinic", address).href);
  await shows(guest, "new");
  await expect.poll(() => tables(guest, "new")).toContain("appointments");
  // For this visit only: the browser forgets it together with its last window.
  expect(await cookie(context)).toMatchObject([{ value: "new-visit", expires: -1 }]);
  // Pasted into the address of a classic page that is open already, such a link only changes what stands after the "#".
  await guest.goto(new URL("/generator/?look=classic", address).href);
  await shows(guest, "classic");
  // Open means started: while the classic generator starts, it takes a link it cannot read out of the address by itself.
  await expect.poll(() => tables(guest, "classic")).toEqual(["users"]);
  await guest.evaluate((hash) => {
    window.location.hash = hash;
  }, new URL(address).hash);
  await shows(guest, "new");
  await expect.poll(() => tables(guest, "new")).toEqual(["customers", "products", "orders", "order_lines"]);
  // A link of the classic design still opens there, for somebody who has not come through such a link.
  await guest.goto(new URL("/?look=classic", address).href);
  await guest.goto(new URL("/generator/?template=blog", address).href);
  await shows(guest, "classic");
  expect([...wrong, ...faults]).toEqual([]);
  await context.close();
});

test("the button that deletes everything also deletes what the classic design has, and one step brings it back", async ({ page }) => {
  const faults = listen(page);
  const kept = async () => Object.entries(await stored(page)).filter(([name]) => name.includes("seedmill")).sort();
  await saveThere(page, "Shop people", /^Orders/);
  const before = await kept();
  expect(before.map(([name]) => name)).toEqual(["local seedmill:saved:v1", "local seedmill:work:v1"]);
  await open(page, "/privacy/", "new");
  const region = page.getByRole("region", { name: "Saved in this browser" });
  const button = region.getByRole("button", { name: "Delete the saved work" });
  await expect(region).toContainText("Open in the classic design");
  await expect(region).toContainText("Shop people");
  await button.click();
  await expect(region).toContainText("There is no work in this browser.");
  await expect(button).toBeDisabled();
  expect(await kept()).toEqual([]);
  await page.locator(".k-toast").filter({ hasText: "Deleted the saved work" }).getByRole("button", { name: "Undo" }).last().click();
  await expect(region).toContainText("Shop people");
  expect(await kept()).toEqual(before);
  await button.click();
  await expect(button).toBeDisabled();
  await open(page, "/generator/", "classic");
  await expect.poll(() => tables(page, "classic")).toEqual(["users"]);
  expect(faults).toEqual([]);
});

test("the last letters before the button is pressed are not lost", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/generator/", "classic");
  await templateThere(page, /^Orders/);
  await written(page);
  await tableName(page).fill("");
  await tableName(page).pressSequentially("harvest_2027");
  // At once: the classic design writes its open work only a moment after the last change.
  await press(page, "classic");
  await expect.poll(() => tables(page, "new")).toEqual(["harvest_2027"]);
  await open(page, "/generator/", "classic");
  await expect(tableName(page)).toHaveValue("harvest_2027");
  expect(faults).toEqual([]);
});

test("the classic design counts rows the way people write them", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/generator/", "classic");
  // "1.500" used to be one row, and "2,000" was ignored.
  for (const [typed, used] of [["1.500", "1500"], ["2,000", "2000"], ["1 250", "1250"]]) {
    await type(page, rows(page), typed);
    await expect(rows(page), typed).toHaveValue(used);
  }
  const { bytes } = await harvest(page);
  expect(bytes.toString("utf8").trim().split("\n").length).toBeGreaterThan(1250);
  expect(faults).toEqual([]);
});
