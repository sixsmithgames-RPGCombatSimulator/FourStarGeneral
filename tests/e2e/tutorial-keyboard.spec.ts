import { expect, test, type Page } from "@playwright/test";

/** Enters guided requisition through the same title control as a new player. */
async function openTraining(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: /Training Exercise/ }).click();
  await expect(page.locator(".tutorial-title")).toHaveText("Welcome To Training", { timeout: 20_000 });
  await expect(page.locator("#screenTransitionStatus")).toBeHidden();
}

test("tutorial buttons respect keyboard focus and activate exactly once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTraining(page);

  const next = page.getByRole("button", { name: "Continue", exact: true });
  const previous = page.getByRole("button", { name: "Previous step" });
  const skip = page.getByRole("button", { name: "Skip tutorial" });
  const panel = page.locator(".tutorial-panel");
  const title = panel.locator(".tutorial-title");
  const dialog = page.locator("#tutorialOverlayContainer");

  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title).toHaveText("Choose Your Force");
  await expect(next).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(previous).toBeFocused();
  await page.keyboard.press("Space");
  await expect(title).toHaveText("Welcome To Training");

  await expect(next).toBeFocused();
  await page.keyboard.press("Space");
  await expect(title).toHaveText("Choose Your Force");
  await page.keyboard.press("Enter");
  await expect(title).toHaveText("Form The Line");
  await expect(dialog).toHaveAttribute("aria-modal", "false");
  await expect(panel).toBeFocused();
  await expect(previous).toBeHidden();

  const infantry = page.locator('li[data-key="infantry"]');
  const recruit = infantry.getByRole("button", { name: /Increase Infantry Battalion/ });
  await recruit.focus();
  for (const quantity of ["1", "2"]) {
    await page.keyboard.press("Enter");
    await expect(infantry).toHaveAttribute("data-quantity", quantity);
    await expect(recruit).toBeFocused();
    await expect(title).toHaveText("Form The Line");
  }
  await page.keyboard.press("Enter");
  await expect(infantry).toHaveAttribute("data-quantity", "3");
  await expect(title).toHaveText("Attach Armor");
  await expect(panel).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#precombatScreen")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Return to Headquarters" })).toBeFocused();
});
