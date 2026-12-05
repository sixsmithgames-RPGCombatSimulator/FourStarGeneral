import { expect, test, type Page } from "@playwright/test";

/** Opens the Infantry lesson with the same visible controls available to a first-time player. */
async function openInfantryLesson(page: Page): Promise<void> {
  await page.getByRole("button", { name: /Training Exercise/ }).click();
  const tutorial = page.getByRole("dialog", { name: "Welcome To Training" });
  await tutorial.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("dialog", { name: "Choose Your Force" }).getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("dialog", { name: "Form The Line" })).toBeVisible();
}

test.use({ viewport: { width: 1440, height: 900 } });

test("requires the guided formations before deployment and recovers a removed purchase", async ({ page }) => {
  await page.goto("/");
  await openInfantryLesson(page);
  const increase = page.getByRole("button", { name: /^Increase Infantry Battalion/ });
  const decrease = page.getByRole("button", { name: /^Decrease Infantry Battalion/ });
  const beginBattle = page.getByRole("button", { name: "Begin Battle", exact: true });

  await increase.click();
  await expect(beginBattle).toBeDisabled();
  await expect(page.getByRole("dialog", { name: "Form The Line" })).toBeVisible();
  await increase.click();
  await increase.click();
  await expect(page.getByRole("dialog", { name: "Attach Armor" })).toBeVisible();

  await decrease.click();
  const infantryLesson = page.getByRole("dialog", { name: "Form The Line" });
  await expect(infantryLesson).toBeVisible();
  await expect(infantryLesson.getByRole("button", { name: "To continue, complete the action above" })).toBeDisabled();
  await expect(page.locator("li[data-key='infantry'] .allocation-count")).toHaveText("2");
  await expect(beginBattle).toBeDisabled();

  await increase.click();
  await expect(page.getByRole("dialog", { name: "Attach Armor" })).toBeVisible();
});

test("preset, reset, returning to Headquarters and Skip leave a valid way forward", async ({ page }) => {
  await page.goto("/");
  await openInfantryLesson(page);
  const beginBattle = page.getByRole("button", { name: "Begin Battle", exact: true });
  const applyPreset = page.getByRole("button", { name: "Use Preset Allocations" });
  const infantryLesson = page.getByRole("dialog", { name: "Form The Line" });

  await applyPreset.click();
  await expect(page.getByRole("dialog", { name: "Begin Deployment" })).toBeVisible();
  await expect(beginBattle).toBeEnabled();
  await page.getByRole("button", { name: /^Decrease Engineering Corps/ }).click();
  await expect(page.getByRole("dialog", { name: "Bring Engineers" })).toBeVisible();
  await expect(beginBattle).toBeDisabled();
  await page.getByRole("button", { name: /^Increase Engineering Corps/ }).click();
  await expect(page.getByRole("dialog", { name: "Begin Deployment" })).toBeVisible();
  await expect(beginBattle).toBeEnabled();

  await page.getByRole("button", { name: "Reset Allocations" }).click();
  await expect(infantryLesson).toBeVisible();
  await expect(beginBattle).toBeDisabled();
  await page.getByRole("button", { name: "Return to Headquarters" }).click();
  await expect(page.locator("#tutorialOverlayContainer")).toBeHidden();

  await openInfantryLesson(page);
  await page.getByRole("button", { name: /^Increase Infantry Battalion/ }).click();
  await expect(beginBattle).toBeDisabled();
  await infantryLesson.getByRole("button", { name: "Skip tutorial" }).click();
  await expect(beginBattle).toBeEnabled();
  await beginBattle.click();
  await expect(page.locator("#deploymentPanel")).toBeVisible();
  await expect(page.locator("#tutorialOverlayContainer")).toBeHidden();

  await page.reload();
  await openInfantryLesson(page);
  await expect(page.locator("li[data-key='infantry'] .allocation-count")).toHaveText("0");
});
