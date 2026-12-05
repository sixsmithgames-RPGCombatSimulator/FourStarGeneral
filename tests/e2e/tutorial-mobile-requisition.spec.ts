import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

/**
 * Reads the button's painted hit area without Playwright scrolling it into view.
 * The lesson must expose the whole control inside both actual scrollports.
 */
async function readPurchaseHitArea(button: Locator): Promise<{ x: number; y: number; blockedBy: string[] }> {
  return button.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const prompt = document.querySelector(".tutorial-panel")!.getBoundingClientRect();
    const list = element.closest(".allocation-items")!.getBoundingClientRect();
    const content = element.closest(".screen-content")!.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const blockedBy: string[] = [];
    if (rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight) {
      blockedBy.push("viewport");
    }
    for (const [name, viewport] of [["list", list], ["requisition page", content]] as const) {
      if (rect.left < viewport.left || rect.top < viewport.top || rect.right > viewport.right || rect.bottom > viewport.bottom) {
        blockedBy.push(name);
      }
    }
    if (rect.left < prompt.right && rect.right > prompt.left && rect.top < prompt.bottom && rect.bottom > prompt.top) {
      blockedBy.push("tutorial prompt");
    }
    const samplePoints = [
      [x, y], [x, rect.top + 4], [x, rect.bottom - 4], [rect.left + 4, y], [rect.right - 4, y]
    ];
    for (const [px, py] of samplePoints) {
      const hit = document.elementFromPoint(px, py);
      if (!element.contains(hit)) blockedBy.push(hit?.className.toString() ?? "no hit");
    }
    return { x, y, blockedBy };
  });
}

/** Checks the highlighted real plus, then uses pointer coordinates without implicit scrolling. */
async function buyFormation(
  page: Page,
  key: string,
  quantity: number,
  activate: (x: number, y: number) => Promise<void>,
  evidence?: string
): Promise<{ x: number; y: number }> {
  const row = page.locator(`li.allocation-item[data-key="${key}"]`);
  const plus = row.locator('button[data-action="increment"]');
  await expect(plus).toBeEnabled();
  await expect.poll(async () => (await readPurchaseHitArea(plus)).blockedBy, {
    message: `The required ${key} + should be reachable without additional scrolling`
  }).toEqual([]);
  await expect(page.locator("#precombatScreen .tutorial-highlight")).toHaveCount(1);
  await expect(plus).toHaveAttribute("data-tutorial-target", "true");
  if (evidence) await page.screenshot({ path: evidence });
  const { x, y } = await readPurchaseHitArea(plus);
  await activate(x, y);
  await expect(row).toHaveAttribute("data-quantity", String(quantity));
  return { x, y };
}

for (const input of ["mouse", "touch"] as const) {
  test(`mobile purchase lessons keep the required + visible for ${input}`, async ({ page }, info) => {
    test.setTimeout(90_000);
    const activate = input === "mouse" ? page.mouse.click.bind(page.mouse) : page.touchscreen.tap.bind(page.touchscreen);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.getByRole("button", { name: /Training Exercise/ }).click();
    for (const name of ["Welcome To Training", "Choose Your Force"]) {
      await page.getByRole("dialog", { name }).getByRole("button", { name: "Continue" }).click();
    }
    await expect(page.getByRole("dialog", { name: "Form The Line" })).toBeVisible();
    const first = await buyFormation(page, "infantry", 1, activate, info.outputPath("infantry.png"));
    for (const quantity of [2, 3]) {
      await expect(page.getByRole("dialog", { name: "Form The Line" })).toBeVisible();
      const next = await buyFormation(page, "infantry", quantity, activate);
      expect(Math.abs(next.x - first.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(next.y - first.y)).toBeLessThanOrEqual(1);
    }
    await expect(page.getByRole("dialog", { name: "Attach Armor" })).toBeVisible();
    await buyFormation(page, "tank", 1, activate, info.outputPath("armor.png"));
    for (const key of ["heavyTankCompany", "tankDestroyerCompany", "engineer", "flakBattery", "reconBike", "howitzer"]) {
      await buyFormation(page, key, 1, activate);
    }
    await expect(page.getByRole("dialog", { name: "Stock Shells" })).toBeVisible();
    await buyFormation(page, "ammo", 1, activate, info.outputPath("ammunition.png"));
    await expect(page.getByRole("dialog", { name: "Recovery Teams" })).toBeVisible();
    await buyFormation(page, "medic", 1, activate, info.outputPath("medical.png"));
    await expect(page.getByRole("dialog", { name: "Recovery Teams" })).toBeVisible();
    await buyFormation(page, "maintenance", 1, activate, info.outputPath("recovery.png"));
    await expect(page.getByRole("dialog", { name: "Begin Deployment" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Begin Battle", exact: true })).toBeEnabled();
  });
}
