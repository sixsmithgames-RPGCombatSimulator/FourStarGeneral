import { expect, test, type Locator, type Page } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { expectGuidedPolygonVisible, waitForTutorialPanelEntrance } from "./support/tutorialEvidence";
import { expectAirReadinessVisible } from "./support/airReadinessGeometry";
import { expectAirBriefArrow } from "./support/tutorialArrowGeometry";
import { expectTutorialCardVisible } from "./support/tutorialCardGeometry";
import { expectSmokeEdgesReachable } from "./support/smokeEdgeGeometry";

const tutorialPanel = (page: Page): Locator => page.locator(".tutorial-panel");

async function expectTutorialPanelToFit(page: Page): Promise<void> {
  const panel = tutorialPanel(page);
  const viewport = page.viewportSize();
  const bounds = await panel.boundingBox();
  expect(bounds, "The tutorial panel must have measurable bounds.").not.toBeNull();
  if (!bounds || !viewport) {
    return;
  }
  expect(bounds.x, "Tutorial panel must not extend past the left edge.").toBeGreaterThanOrEqual(-1);
  expect(bounds.y, "Tutorial panel must not extend above the viewport.").toBeGreaterThanOrEqual(-1);
  expect(bounds.x + bounds.width, "Tutorial panel must fit the viewport width.").toBeLessThanOrEqual(viewport.width + 1);
  expect(bounds.y + bounds.height, "Tutorial panel must fit the viewport height.").toBeLessThanOrEqual(viewport.height + 1);

  const contentClipped = await panel.locator(".tutorial-panel-content").evaluate((element) =>
    element.scrollHeight > element.clientHeight + 1
  );
  expect(contentClipped, "Tutorial copy must not be clipped inside the panel.").toBe(false);
}

/** Capture settled prompt state, without changing game state or finishing animations. */
async function captureTutorialScreenshot(page: Page, path: string, guidedHex = false): Promise<void> {
  await waitForTutorialPanelEntrance(page);
  await expectTutorialPanelToFit(page);
  if (guidedHex) await expectGuidedPolygonVisible(page);
  await page.screenshot({ path });
  if (path.endsWith("fire-order.png")) await page.locator("#battleScreen .map-viewport").screenshot({ path: path.replace(/\.png$/, "-map.png") });
}

async function waitForTutorialPhase(page: Page, phase: string, timeout = 12_000): Promise<void> {
  await expect(tutorialPanel(page)).toHaveClass(new RegExp(`tutorial-phase-${phase}(?:\\s|$)`), { timeout });
  await expectTutorialPanelToFit(page);
}

async function waitForAnyTutorialPhase(page: Page, phases: string[], timeout = 12_000): Promise<string> {
  await expect.poll(async () => {
    const className = await tutorialPanel(page).getAttribute("class");
    return phases.find((phase) => className?.split(/\s+/).includes(`tutorial-phase-${phase}`)) ?? "";
  }, { timeout }).not.toBe("");

  const className = await tutorialPanel(page).getAttribute("class");
  const matchedPhase = phases.find((phase) => className?.split(/\s+/).includes(`tutorial-phase-${phase}`));
  expect(matchedPhase, `Expected one of these tutorial phases: ${phases.join(", ")}.`).toBeTruthy();
  await expectTutorialPanelToFit(page);
  return matchedPhase ?? "";
}

async function continueTutorial(page: Page, input: BattlefieldInput = "mouse"): Promise<void> {
  const button = page.locator("#tutorialOverlayContainer:not(.hidden) .tutorial-action-btn");
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  await activateOrderControl(button, input);
}

async function addAllocation(page: Page, key: string, quantity: number, input: BattlefieldInput): Promise<void> {
  const item = page.locator(`li.allocation-item[data-key="${key}"]`);
  const increment = item.locator('[data-action="increment"]');
  await expect(item).toBeVisible();
  for (let index = 0; index < quantity; index += 1) {
    await activateOrderControl(increment, input);
    await page.waitForTimeout(120);
  }
}

async function readRemainingRequisitionPoints(page: Page): Promise<number> {
  const remainingText = await page.locator("#budgetRemaining").textContent();
  const match = remainingText?.match(/[\d,]+/);
  expect(match, "Budget remaining must render a numeric RP value.").not.toBeNull();
  return Number.parseInt(match?.[0].replace(/,/g, "") ?? "0", 10);
}

type BattlefieldInput = "mouse" | "touch" | "keyboard";

/** Uses the real map cursor and activation keys to issue the same order as pointer input. */
async function activateBattleHex(page: Page, hex: Locator, input: BattlefieldInput): Promise<void> {
  if (input === "touch") {
    await hex.tap();
  } else if (input === "keyboard") {
    const key = await hex.getAttribute("data-hex");
    const map = page.getByRole("application", { name: "Battlefield" });
    await expect(map).toBeVisible();
    await map.focus();
    const cursor = map.locator('[data-keyboard-cursor="true"]');
    for (let index = 0; index < 85; index++) {
      if (await cursor.count() && await cursor.getAttribute("data-hex") === key) break;
      await page.keyboard.press("PageDown");
    }
    await expect(cursor).toHaveAttribute("data-hex", key ?? "");
    await page.keyboard.press("Enter");
  } else {
    await hex.click();
  }
}

/** Activates the game's native button or its focusable edge control. */
async function activateOrderControl(control: Locator, input: BattlefieldInput): Promise<void> {
  await expect(control).toBeEnabled();
  if (input === "keyboard") await control.press("Enter");
  else if (input === "touch") await control.tap();
  else await control.click();
}

async function clickGuidedHex(page: Page, input: BattlefieldInput): Promise<string> {
  const guidedHex = page.locator('#battleMapCanvas [data-tutorial-guided-hex="true"]');
  await expect(guidedHex).toHaveCount(1);
  const hexKey = await guidedHex.getAttribute("data-hex");
  expect(hexKey, "Guided tutorial hex must expose its map coordinate.").toBeTruthy();
  await page.waitForTimeout(550);
  await activateBattleHex(page, guidedHex, input);
  return hexKey ?? "";
}

async function clickFirstAvailableEdge(page: Page, input: BattlefieldInput): Promise<void> {
  const dialog = page.locator("#battleFortificationFacing:not(.hidden)");
  await expect(dialog).toBeVisible();
  const edges = dialog.locator('[data-fortification-edge]:not([aria-disabled="true"])');
  const edgeCount = await edges.count();
  expect(edgeCount, "The order must provide at least one legal hex edge.").toBeGreaterThan(0);
  await activateOrderControl(edges.nth(0), input);
  await expect(dialog).toBeHidden();
}

async function clickRecommendedFortificationEdge(page: Page, input: BattlefieldInput): Promise<void> {
  const dialog = page.locator("#battleFortificationFacing");
  await expect(dialog).toBeVisible();
  const recommendedEdge = dialog.locator('[data-fortification-recommended="true"]');
  await expect(recommendedEdge).toHaveCount(1);
  if (input === "keyboard") await expect(recommendedEdge).toBeFocused();
  await activateOrderControl(recommendedEdge, input);
  await expect(dialog).toBeHidden();
}

async function expectSpotlightAround(page: Page, target: Locator): Promise<void> {
  const spotlight = page.locator(".tutorial-spotlight:not(.hidden)");
  await expect(spotlight).toBeVisible();
  await expect.poll(async () => {
    const targetBounds = await target.boundingBox();
    const spotlightBounds = await spotlight.boundingBox();
    if (!targetBounds || !spotlightBounds) {
      return false;
    }
    return (
      spotlightBounds.x <= targetBounds.x &&
      spotlightBounds.y <= targetBounds.y &&
      spotlightBounds.x + spotlightBounds.width >= targetBounds.x + targetBounds.width &&
      spotlightBounds.y + spotlightBounds.height >= targetBounds.y + targetBounds.height &&
      spotlightBounds.width <= targetBounds.width + 60 &&
      spotlightBounds.height <= targetBounds.height + 60
    );
  }).toBe(true);
}

async function expectBattleTopRailToFit(page: Page): Promise<void> {
  const compactLayout = (page.viewportSize()?.width ?? 0) <= 600;
  const header = page.locator(".battle-map-header.initiative-controls-active");
  const titleRow = header.locator(".battle-map-title-block");
  const operation = header.locator(".battle-operation-identity");
  const objective = header.locator("#battleCycleObjective");
  const turn = header.locator(".turn-status");
  const commandGroup = header.locator(".battle-map-header__command-group");
  const activityToggle = page.locator("#battleActivityLogToggle");

  await expect(header).toBeVisible();
  await expect(commandGroup).toBeVisible();
  let lastFailureSignature = "";
  await expect.poll(async () => {
    const toggleVisible = await activityToggle.isVisible();
    const [headerBounds, titleBounds, operationBounds, objectiveBounds, turnBounds, commandBounds, toggleBounds] = await Promise.all([
      header.boundingBox(),
      titleRow.boundingBox(),
      operation.boundingBox(),
      objective.boundingBox(),
      turn.boundingBox(),
      commandGroup.boundingBox(),
      toggleVisible ? activityToggle.boundingBox() : Promise.resolve(null)
    ]);
    if (!headerBounds || !titleBounds || !operationBounds || !objectiveBounds || !turnBounds || !commandBounds) {
      return false;
    }

    const titleClearsCommands = titleBounds.y + titleBounds.height <= commandBounds.y + 1;
    const objectiveSharesTitleRow = objectiveBounds.y < operationBounds.y + operationBounds.height
      && operationBounds.y < objectiveBounds.y + objectiveBounds.height;
    const turnSharesTitleRow = turnBounds.y < objectiveBounds.y + objectiveBounds.height
      && objectiveBounds.y < turnBounds.y + turnBounds.height;
    const commandsFitHeader = commandBounds.x + commandBounds.width <= headerBounds.x + headerBounds.width + 1;
    const commandsClearToggle = !toggleBounds || commandBounds.x + commandBounds.width <= toggleBounds.x + 1;
    const contextAligned = compactLayout || (objectiveSharesTitleRow && turnSharesTitleRow);
    const fits = titleClearsCommands && contextAligned && commandsFitHeader && commandsClearToggle;
    if (!fits) {
      const signature = JSON.stringify({
        headerBounds,
        titleBounds,
        operationBounds,
        objectiveBounds,
        turnBounds,
        commandBounds,
        toggleBounds,
        titleClearsCommands,
        contextAligned,
        commandsFitHeader,
        commandsClearToggle
      });
      if (signature !== lastFailureSignature) {
        lastFailureSignature = signature;
        console.info(`[Tutorial geometry] Battle top rail does not fit: ${signature}`);
      }
    }
    return fits;
  }).toBe(true);
  // The group's outer box can fit while a narrow button paints its label over its neighbour.
  const commands = await commandGroup.locator('.turn-controls-buttons button').evaluateAll(buttons => buttons.map(button => {
    const box = button.getBoundingClientRect();
    return { label: button.textContent?.trim(), left: box.left, right: box.right, width: box.width,
      height: box.height, scrollWidth: button.scrollWidth, clientWidth: button.clientWidth };
  }));
  expect(commands.length, 'Initiative commands are present').toBeGreaterThan(0);
  for (const [index, command] of commands.entries()) {
    expect(command.scrollWidth, `${command.label} fits its own button`).toBeLessThanOrEqual(command.clientWidth + 1);
    expect(command.width, `${command.label} retains a 44px target`).toBeGreaterThanOrEqual(43.99);
    expect(command.height, `${command.label} retains a 44px target`).toBeGreaterThanOrEqual(43.99);
    if (index > 0) expect(commands[index - 1].right, 'Adjacent initiative commands do not overlap').toBeLessThanOrEqual(command.left + 1);
  }
}

/** Inspect the topmost painted outline, not the terrain stroke underneath it. */
async function expectReducedMotionTargetColor(hex: Locator, stroke: string): Promise<void> {
  const key: string = await hex.getAttribute('data-hex') ?? '';
  const tile: Locator = hex.page().locator(`.hex-outline-cell[data-outline-hex="${key}"] .hex-outline-core`);
  await expect(tile).toHaveCSS('animation-name', 'none');
  await expect(tile, 'Target color must match the tutorial instruction without animation').toHaveCSS('stroke', stroke);
}

async function expectBattleSoundCapabilityContract(page: Page): Promise<void> {
  const soundToggle = page.locator("#battleSoundToggle");
  const soundValue = soundToggle.locator("[data-settings-value]");
  await expect(soundToggle).toContainText("Battle Sound");

  if (await soundToggle.isEnabled()) {
    await expect(soundValue).toHaveText("On");
    await expect(soundToggle).toHaveAttribute("aria-pressed", "true");
    await expect(soundToggle).toHaveAttribute("aria-checked", "true");
    await expect(soundToggle).toHaveAttribute("data-sound-enabled", "true");
    await expect(soundToggle).toHaveAttribute("data-sound-preference", "true");
    expect(
      await soundToggle.getAttribute("aria-disabled"),
      "Available battle audio must remain an operable settings control."
    ).toBeNull();

    await soundToggle.click();
    await expect(soundValue).toHaveText("Off");
    await expect(soundToggle).toHaveAttribute("aria-pressed", "false");
    await expect(soundToggle).toHaveAttribute("data-sound-enabled", "false");
    await soundToggle.click();
    await expect(soundValue).toHaveText("On");
    await expect(soundToggle).toHaveAttribute("aria-pressed", "true");
    await expect(soundToggle).toHaveAttribute("data-sound-enabled", "true");
    return;
  }

  await expect(soundToggle).toBeDisabled();
  await expect(soundValue).toHaveText("Unavailable");
  await expect(soundToggle).toHaveAttribute("aria-disabled", "true");
  await expect(soundToggle).toHaveAttribute("aria-pressed", "false");
  await expect(soundToggle).toHaveAttribute("aria-checked", "false");
  await expect(soundToggle).toHaveAttribute("data-sound-enabled", "false");
  await expect(soundToggle).toHaveAttribute("data-sound-preference", "true");
  await expect(soundToggle).toHaveAttribute("aria-label", /Web Audio API.+Use a browser with Web Audio support\./);
  await expect(soundToggle).toHaveAttribute("title", /Web Audio API.+Use a browser with Web Audio support\./);
}

async function expectBattleTopRailContent(page: Page, outputPath: string): Promise<void> {
  await expect(page.locator("#battleMissionTitle")).not.toHaveText(/Mission Briefing|Operation Pending/);
  await expect(page.locator("#battleTurnIndicator")).toHaveText(/\d+ of \d+/);
  await expect(page.locator("#battleObjectiveIndex")).toContainText(/Objective 1 of/);
  await expect(page.locator("#battleObjectiveTitle")).not.toHaveText(/Awaiting orders|Objective awaiting confirmation/);
  await expect(page.locator("#battleObjectiveStatus")).toHaveText(/In Progress|Secured/);

  const settingsToggle = page.locator("#battleSettingsToggle");
  await settingsToggle.click();
  await expect(settingsToggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#battleSettingsMenu")).toBeVisible();
  await expect(page.locator("#battleSettingsMenu #endMissionButton")).toBeVisible();
  await expect(page.locator(".battle-map-title-row > #endMissionButton")).toHaveCount(0);
  await expect(page.locator("#battleAnimationToggle")).toContainText("Movement Animation");
  await expectBattleSoundCapabilityContract(page);
  await page.locator("#battleAnimationToggle").click();
  await expect(page.locator("#battleAnimationToggle [data-settings-value]")).toHaveText("Quick Moves");
  await page.locator("#battleAnimationToggle").click();
  await expect(page.locator("#battleAnimationToggle [data-settings-value]")).toHaveText("Full Paths");
  await page.screenshot({ path: outputPath });
  await settingsToggle.click();
  await expect(page.locator("#battleSettingsMenu")).toBeHidden();

  const objectiveLabel = page.locator("#battleObjectiveIndex");
  await page.locator("#battleCycleObjective").click();
  await page.locator("#battleCycleObjective").click();
  await expect(objectiveLabel).toContainText("Objective 2 of");
}

async function expectMiniBriefStep(
  page: Page,
  indicator: string,
  title: string,
  targetSelector: string
): Promise<void> {
  await expect(page.locator("#tutorialOverlayContainer")).not.toHaveClass(/hidden/);
  await expect(page.locator(".tutorial-step-indicator")).toHaveText(indicator);
  await expect(page.locator(".tutorial-title")).toHaveText(title);
  await expectTutorialPanelToFit(page);
  const target = page.locator(targetSelector).first();
  await expect(target).toBeVisible();
  await expectSpotlightAround(page, target);
}

async function advanceMiniBrief(page: Page): Promise<void> {
  const action = page.locator(".tutorial-action-btn");
  await expect(action).toBeVisible();
  await expect(action).toBeEnabled();
  await action.click();
}

async function closeStandardBattlePopup(page: Page): Promise<void> {
  await page.locator("#battlePopupClose").click();
  await expect(page.locator("#battlePopupLayer")).toHaveClass(/hidden/);
}

async function walkSidebarMiniTutorials(page: Page, outputPath: (name: string) => string): Promise<void> {
  await page.locator('[data-popup="baseOperations"]').click();
  await expectMiniBriefStep(page, "OPS Brief 1 of 3", "The Command Post", "#warRoomOverlay [data-war-room-command-strip]");
  await advanceMiniBrief(page);
  const opsTarget = "#warRoomOverlay [data-hotspot-id='requisitions']";
  await expectMiniBriefStep(page, "OPS Brief 2 of 3", "Open A Report", opsTarget);
  await expect(page.locator(".tutorial-action-btn")).toBeHidden();
  await expect(page.locator(".tutorial-action-hint")).toHaveText("Select the marked Requisitions folder.");
  await expectTutorialCardVisible(page, page.locator(opsTarget));
  await captureTutorialScreenshot(page, outputPath("sidebar-ops-hotspot.png"));
  await page.locator(opsTarget).click();
  await expectMiniBriefStep(page, "OPS Brief 3 of 3", "Read The Report", "#warRoomDetail");
  await expectTutorialCardVisible(page, page.locator("#warRoomDetail"));
  await captureTutorialScreenshot(page, outputPath("sidebar-ops-brief.png"));
  await advanceMiniBrief(page);
  await page.locator("#warRoomClose").click();

  await page.locator('[data-popup="generalProfile"]').click();
  await expectMiniBriefStep(page, "General Brief 1 of 3", "Your Command Record", ".general-profile__identity");
  await captureTutorialScreenshot(page, outputPath("sidebar-general-brief.png"));
  await advanceMiniBrief(page);
  await expectMiniBriefStep(page, "General Brief 2 of 3", "Command Bonuses", "#generalProfileStats");
  await expect(page.locator('.general-profile__benefit dt')).toHaveText(['Accuracy Bonus', 'Damage Bonus', 'Mobility Bonus', 'Supply Bonus']);
  await expect(tutorialPanel(page)).toContainText('accuracy, damage, mobility and supply');
  await expect(tutorialPanel(page)).not.toContainText('reconnaissance');
  await expectTutorialCardVisible(page, page.locator('#generalProfileStats'));
  await captureTutorialScreenshot(page, outputPath('sidebar-general-bonuses.png'));
  await advanceMiniBrief(page);
  await expectMiniBriefStep(page, "General Brief 3 of 3", "Traits And Directives", "#generalProfileDirectives");
  await expect(page.locator('#generalProfileHistory')).toContainText('0 victories.');
  await expect(page.locator('#generalProfileHistory')).not.toContainText('victoryies');
  await advanceMiniBrief(page);
  await closeStandardBattlePopup(page);

  await page.locator('[data-popup="recon"]').click();
  await expectMiniBriefStep(page, "Recon Brief 1 of 3", "The Observation Net", ".recon-readiness-board");
  await advanceMiniBrief(page);
  await expectMiniBriefStep(page, "Recon Brief 2 of 3", "Your Observers", ".recon-observer-card");
  await advanceMiniBrief(page);
  await expectMiniBriefStep(page, "Recon Brief 3 of 3", "Read The Contact", ".recon-contact-item");
  await expect(tutorialPanel(page)).toContainText('position, activity, observation source and estimated strength');
  await expect(tutorialPanel(page)).not.toContainText(/age,|confidence/);
  const firstContact = page.locator('.recon-contact-item').first();
  await expectTutorialCardVisible(page, firstContact);
  await expect(firstContact.locator('.recon-contact-pill').first()).not.toBeEmpty();
  await expect(firstContact.locator('.recon-contact-pill--activity')).toContainText(/Holding|Maneuvering|Engaged/i);
  await expect(firstContact.locator('.recon-contact-item__meta')).toContainText(/Direct sight|Tracked by recon|Spotted/);
  await expect(firstContact.locator('.recon-contact-item__meta')).toContainText(/Strength est\.|Strength unknown/);
  await captureTutorialScreenshot(page, outputPath("sidebar-recon-brief.png"));
  await advanceMiniBrief(page);
  await closeStandardBattlePopup(page);

  await page.locator('[data-popup="airSupport"]').click();
  await expectMiniBriefStep(page, "Air Brief 1 of 4", "Air Readiness", ".air-readiness-board");
  await waitForTutorialPanelEntrance(page);
  await expectAirReadinessVisible(page);
  await captureTutorialScreenshot(page, outputPath("sidebar-air-readiness.png"));
  await advanceMiniBrief(page);
  await expectMiniBriefStep(page, "Air Brief 2 of 4", "Choose The Mission", "[data-air-mission-tabs]");
  await expect(page.locator(".tutorial-action-btn")).toBeHidden();
  await expect(page.locator(".tutorial-action-hint")).toHaveText("Select a mission type on the sortie board.");
  await page.locator("[data-air-mission-tab]").first().click();
  await expectMiniBriefStep(page, "Air Brief 3 of 4", "Prepare The Sortie", "[data-air-sortie-board]");
  await expect(page.locator(".tutorial-action-btn")).toHaveText("Show Operations Log");
  await expectAirBriefArrow(page);
  await captureTutorialScreenshot(page, outputPath("sidebar-air-brief.png"));
  await advanceMiniBrief(page);
  await expectMiniBriefStep(page, "Air Brief 4 of 4", "Track Every Sortie", ".air-section");
  await advanceMiniBrief(page);
  await closeStandardBattlePopup(page);

  await page.locator('[data-popup="logistics"]').click();
  await expectMiniBriefStep(page, "Logistics Brief 1 of 4", "Supply Situation", "[data-logistics-overview]");
  await advanceMiniBrief(page);
  const ammoCard = '[data-logistics-resource="ammo"]';
  await expectMiniBriefStep(page, "Logistics Brief 2 of 4", "Where The Supply Is", ammoCard);
  await expect(page.locator('.battle-popup[data-popup-key="logistics"]')).toBeInViewport({ ratio: 0.99 });
  await expectTutorialCardVisible(page, page.locator(ammoCard));
  await captureTutorialScreenshot(page, outputPath("sidebar-logistics-stocks.png"));
  await advanceMiniBrief(page);
  await expectMiniBriefStep(
    page,
    "Logistics Brief 3 of 4",
    "Set Supply Priority",
    '.logistics-priority-card [data-logistics-priority="critical"]'
  );
  await captureTutorialScreenshot(page, outputPath("sidebar-logistics-brief.png"));
  await expect(page.locator(".tutorial-action-btn")).toBeHidden();
  const priority = page.locator('.logistics-priority-card [data-logistics-priority="critical"]').first();
  const priorityUnit = await priority.getAttribute("data-logistics-priority-unit-id");
  expect(priorityUnit).toBeTruthy();
  await priority.click();
  await expect(page.locator(`[data-logistics-priority="critical"][data-logistics-priority-unit-id="${priorityUnit}"]`))
    .toHaveAttribute("aria-pressed", "true");
  const convoyTarget = '[data-logistics-convoys] > :is(.logistics-convoy-item, .logistics-panel__empty)';
  await expectMiniBriefStep(page, "Logistics Brief 4 of 4", "Follow The Convoys", convoyTarget);
  await expect(page.locator('[data-logistics-care-teams] .tutorial-highlight')).toHaveCount(0);
  await expect(page.locator(`${convoyTarget}.tutorial-highlight`)).toHaveCount(1);
  await expect(tutorialPanel(page)).toContainText('No active convoys');
  await expectTutorialCardVisible(page, page.locator(convoyTarget).first());
  await captureTutorialScreenshot(page, outputPath('sidebar-logistics-convoys.png'));
  await advanceMiniBrief(page);
  await closeStandardBattlePopup(page);

  await page.locator('[data-popup="armyRoster"]').click();
  await expectMiniBriefStep(page, "Roster Brief 1 of 4", "Order Of Battle", ".army-roster-summary");
  await expectTutorialCardVisible(page, page.locator(".army-roster-summary"));
  await advanceMiniBrief(page);
  const combatEntry = '[data-roster-list="frontline"] [data-combat-formation]';
  await expectMiniBriefStep(page, "Roster Brief 2 of 4", "Frontline Readiness", combatEntry);
  await expect(page.locator(combatEntry).first().locator('abbr')).toHaveText(['STR', 'EXP', 'AMMO', 'FUEL']);
  await expect(tutorialPanel(page)).toContainText('strength, experience, ammunition and fuel');
  await expect(tutorialPanel(page)).not.toContainText('movement');
  await expectTutorialCardVisible(page, page.locator(combatEntry).first());
  await captureTutorialScreenshot(page, outputPath('sidebar-roster-readiness.png'));
  await advanceMiniBrief(page);
  await expectMiniBriefStep(page, "Roster Brief 3 of 4", "Reserves And Support", "[data-roster-section=\"reserves\"] > header");
  await advanceMiniBrief(page);
  await expectMiniBriefStep(page, "Roster Brief 4 of 4", "Request Reinforcements", "[data-open-battle-requisitions]");
  await captureTutorialScreenshot(page, outputPath("sidebar-roster-brief.png"));
  await expect(page.locator(".tutorial-action-btn")).toBeHidden();
  await page.locator("[data-open-battle-requisitions]").click();
  await expect(page.locator("#tutorialOverlayContainer")).toHaveClass(/hidden/);
  const requisitions = page.locator('.battle-popup[data-popup-key="battleRequisitions"]');
  await expect(requisitions).toBeVisible();
  const convoy = requisitions.locator('.battle-requisition-card').filter({ hasText: 'Supply Convoy' });
  await expect(convoy).toContainText('Arrives in 3 turns');
  await expect(convoy).not.toContainText('SUPPLY_TRUCK');
  const corpsArtillery = requisitions.locator('.battle-requisition-card').filter({ hasText: 'Corps Artillery Group' });
  await expect(corpsArtillery).toContainText('Arrives next turn');
  await closeStandardBattlePopup(page);
}

async function requisitionTrainingForce(page: Page, input: BattlefieldInput): Promise<void> {
  await waitForTutorialPhase(page, "budget_overview");
  await continueTutorial(page, input);
  await waitForTutorialPhase(page, "unit_categories");
  await continueTutorial(page, input);

  await waitForTutorialPhase(page, "select_infantry");
  await addAllocation(page, "infantry", 3, input);
  await waitForTutorialPhase(page, "select_tanks");
  await addAllocation(page, "tank", 1, input);
  await addAllocation(page, "heavyTankCompany", 1, input);
  await addAllocation(page, "tankDestroyerCompany", 1, input);
  await waitForTutorialPhase(page, "select_engineers");
  await addAllocation(page, "engineer", 1, input);
  await waitForTutorialPhase(page, "select_flak");
  await addAllocation(page, "flakBattery", 1, input);
  await waitForTutorialPhase(page, "select_recon");
  await expect(tutorialPanel(page)).toContainText("Add one Recon Bike Patrol");
  await addAllocation(page, "reconBike", 1, input);
  await waitForTutorialPhase(page, "select_howitzer");
  await expect(tutorialPanel(page)).toContainText("Add one Howitzer Battery");
  await expect(await readRemainingRequisitionPoints(page)).toBeGreaterThanOrEqual(180);
  await addAllocation(page, "howitzer", 1, input);
  await waitForTutorialPhase(page, "select_ammo");
  await addAllocation(page, "ammo", 1, input);
  await waitForTutorialPhase(page, "select_fuel");
  await addAllocation(page, "medic", 1, input);
  await addAllocation(page, "maintenance", 1, input);
  await waitForTutorialPhase(page, "review_allocation");
}

async function enterBattle(page: Page, outputPath: (name: string) => string, input: BattlefieldInput): Promise<void> {
  await activateOrderControl(page.locator("#proceedToBattle"), input);
  await waitForTutorialPhase(page, "ui_overview");
  await continueTutorial(page, input);
  await waitForTutorialPhase(page, "mission_briefing");
  await continueTutorial(page, input);
  await waitForTutorialPhase(page, "deployment_panel_intro");
  await continueTutorial(page, input);
  await waitForTutorialPhase(page, "deployment_intro");
  await continueTutorial(page, input);
  await waitForTutorialPhase(page, "base_camp");

  const baseCampHex = page.locator('#battleMapCanvas [data-hex="5,5"]');
  await expect(baseCampHex).toHaveClass(/deployment-zone/);
  await expectReducedMotionTargetColor(baseCampHex, 'rgb(246, 207, 122)');
  await expect(page.locator("#assignBaseCamp")).toBeDisabled();
  await expectSpotlightAround(page, page.locator('#battleMapCanvas .hex-cell.deployment-zone.tutorial-highlight'));
  await captureTutorialScreenshot(page, outputPath("deployment-base-site.png"));
  await activateBattleHex(page, baseCampHex, input);
  await expect(page.locator("#assignBaseCamp")).toBeEnabled();
  await expectSpotlightAround(page, page.locator("#assignBaseCamp"));
  await captureTutorialScreenshot(page, outputPath("deployment-base-camp.png"));
  await activateOrderControl(page.locator("#assignBaseCamp"), input);

  await waitForTutorialPhase(page, "place_units");
  await activateOrderControl(page.locator("#autoDeployEvenly"), input);
  await waitForTutorialPhase(page, "begin_battle");
  await expect(page.locator("#deploymentZoneList")).toContainText("13/13");
  await expect(page.locator("#deploymentPanel #beginBattle")).toBeVisible();
  await expect(page.locator(".battle-map-title-row #beginBattle")).toHaveCount(0);
  await captureTutorialScreenshot(page, outputPath("deployment-begin-mission.png"));
  await activateOrderControl(page.locator("#beginBattle"), input);
  expect(await tutorialPanel(page).getAttribute("class"), "Begin Mission should replace the old briefing as the deployment controls close.")
    .toContain("tutorial-phase-initiative_order");
  await waitForTutorialPhase(page, "initiative_order", 15_000);
}

async function walkCompleteTutorial(page: Page, outputPath: (name: string) => string, input: BattlefieldInput): Promise<void> {
  // The product's reduced-motion contract freezes pulsing SVG target outlines,
  // keeping tutorial input deterministic for users and browser engines alike.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const trainingExercise = page.getByRole("button", { name: /Training Exercise/ });
  await expect(trainingExercise, "The Four Star General home screen must load before tutorial validation begins.").toBeVisible({
    timeout: 15_000
  });
  await activateOrderControl(trainingExercise, input);
  await requisitionTrainingForce(page, input);
  await enterBattle(page, outputPath, input);
  await expectBattleTopRailToFit(page);
  await captureTutorialScreenshot(page, outputPath("initiative-order.png"));

  await expect(tutorialPanel(page)).toContainText("only the highlighted friendly formations can receive orders");
  await continueTutorial(page, input);
  await waitForTutorialPhase(page, "active_group_units");
  await clickGuidedHex(page, input);

  let reachedEngineerLesson = false;
  for (let reconLessonIndex = 0; reconLessonIndex < 4; reconLessonIndex += 1) {
    await waitForTutorialPhase(page, "movement_intro");
    await expect(tutorialPanel(page)).toContainText("Recon moves quickly");
    await expect(tutorialPanel(page)).toContainText("lightly armed");
    await expect(page.locator("#battleMapCanvas .hex-cell.move-option-highlight")).not.toHaveCount(0);
    await expectReducedMotionTargetColor(page.locator("#battleMapCanvas .hex-cell.move-option-highlight").first(), 'rgb(155, 214, 168)');
    await expectBattleTopRailToFit(page);
    const movementScreenshotName = reconLessonIndex === 0
      ? "20-movement.png"
      : `20-movement-${reconLessonIndex + 1}.png`;
    await page.waitForTimeout(700);
    // The same existing settle wait now precedes the evidence; no additional camera delay.
    await captureTutorialScreenshot(page, outputPath(movementScreenshotName), true);
    await clickGuidedHex(page, input);
    await waitForTutorialPhase(page, "enemy_activation", 15_000);

    const nextPhase = await waitForAnyTutorialPhase(page, ["active_group_units", "engineer_intro"], 20_000);
    if (nextPhase === "engineer_intro") {
      reachedEngineerLesson = true;
      break;
    }
    await clickGuidedHex(page, input);
  }
  expect(reachedEngineerLesson, "The tutorial must drain every recon activation before teaching engineer orders.").toBe(true);

  await clickGuidedHex(page, input);
  await waitForTutorialPhase(page, "intel_overlay_expand");
  await expect(page.locator("#battleIntelOverlayToggle")).toHaveAttribute("data-tutorial-target", "true");
  await expectTutorialCardVisible(page, page.locator("#battleIntelOverlayToggle"));
  await captureTutorialScreenshot(page, outputPath("engineer-compact-card.png"));
  if (input === "keyboard") {
    const map = page.getByRole("application", { name: "Battlefield" });
    const actingHex = map.locator(".hex-cell.is-selected");
    const selectedKey = await actingHex.getAttribute("data-hex");
    await map.focus();
    await page.keyboard.press("ArrowRight");
    await expect(actingHex).toHaveAttribute("data-hex", selectedKey!);
    await expect(map.locator("[data-keyboard-cursor]")).not.toHaveAttribute("data-hex", selectedKey!);
    await page.keyboard.press("Tab");
    await expect(page.locator("#battleIntelOverlayToggle")).toBeFocused();
  }
  await activateOrderControl(page.locator("#battleIntelOverlayToggle"), input);
  await waitForTutorialPhase(page, "engineer_orders");
  await captureTutorialScreenshot(page, outputPath("engineer-work.png"));
  await activateOrderControl(page.locator('#battleIntelOverlay [data-selection-action="fortifications"]'), input);
  const recommendedEdge = page.locator("#battleFortificationFacingPreview [data-fortification-recommended='true']");
  await expect(recommendedEdge).toHaveAttribute("data-tutorial-target", "true");
  await expect(page.locator(".tutorial-spotlight:not(.hidden)")).toBeVisible();
  await expect(tutorialPanel(page)).toContainText("Build Fortifications");
  await expect(tutorialPanel(page)).toContainText("marked edge facing the nearest enemy");
  await captureTutorialScreenshot(page, outputPath("fortification-edge.png"));
  await clickRecommendedFortificationEdge(page, input);
  await waitForTutorialPhase(page, "enemy_response", 15_000);
  await expect(page.locator("#battleActivityLogList")).toContainText(/established .*fortification/i);

  await waitForTutorialPhase(page, "artillery_support_intro", 20_000);
  await expect(tutorialPanel(page)).toContainText("Artillery Support");
  await expect(tutorialPanel(page)).toContainText("Corps Artillery is ready off-map");
  await continueTutorial(page, input);
  await waitForTutorialPhase(page, "select_artillery_observer", 20_000);
  await expect(tutorialPanel(page)).toContainText("Choose Observer");
  await clickGuidedHex(page, input);
  await waitForTutorialPhase(page, "artillery_intro");
  await expect(page.locator('#battleIntelOverlay [data-selection-action="callArtillery"]')).toBeVisible();
  await expect(page.locator('#battleIntelOverlay [data-selection-action="callArtillery"]')).toContainText("Call Corps Artillery Group");
  await expect(tutorialPanel(page)).toContainText("Call Corps Artillery Group");
  await captureTutorialScreenshot(page, outputPath("artillery-order.png"));
  await activateOrderControl(page.locator('#battleIntelOverlay [data-selection-action="callArtillery"]'), input);
  if (input === "keyboard") await expect(page.getByRole("application", { name: "Battlefield" })).toBeFocused();
  const artilleryTargets = page.locator("#battleMapCanvas .hex-cell.deployment-zone:not(.is-selected)");
  const artilleryTargetCount = await artilleryTargets.count();
  expect(artilleryTargetCount, "Call Artillery must expose an observed enemy target.").toBeGreaterThan(0);
  await expectReducedMotionTargetColor(artilleryTargets.first(), 'rgb(246, 207, 122)');
  await page.waitForTimeout(550);
  await activateBattleHex(page, artilleryTargets.nth(0), input);
  await waitForTutorialPhase(page, "post_artillery_enemy_response", 15_000);
  await expect(page.locator("#battleActivityLogList")).toContainText(/requested Corps Artillery.*Impact scheduled/i);

  await waitForTutorialPhase(page, "select_attack_unit", 15_000);
  await clickGuidedHex(page, input);
  await waitForTutorialPhase(page, "attack_intro");
  await captureTutorialScreenshot(page, outputPath("fire-order.png"));
  const attackTargets = page.locator("#battleMapCanvas .hex-cell.attack-target-highlight");
  const attackTargetCount = await attackTargets.count();
  expect(attackTargetCount, "Fire Orders must expose at least one legal enemy target.").toBeGreaterThan(0);
  await expectReducedMotionTargetColor(attackTargets.first(), 'rgb(255, 107, 102)');
  await page.waitForTimeout(550);
  await activateBattleHex(page, attackTargets.nth(0), input);
  await expect(page.locator("#battleAttackConfirm:not(.hidden)")).toBeVisible();
  await expect(tutorialPanel(page)).toBeHidden();
  await expect(page.locator("[data-fire-accuracy]")).toHaveText(/^(?:<0\.1|[0-9]+(?:\.[0-9]+)?)%$/);
  for (const value of await page.locator(".attack-preview-outcome__value").all()) {
    await expect(value).toBeInViewport({ ratio: 0.95 });
  }
  await page.screenshot({ path: outputPath("fire-report.png") });
  if (input === "keyboard") {
    const targetKey = await attackTargets.first().getAttribute("data-hex");
    const map = page.getByRole("application", { name: "Battlefield" });
    await expect(page.locator("#battleAttackConfirm")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator("#battleAttackConfirmCancel")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#battleAttackConfirm")).toBeHidden();
    await expect(map).toBeFocused();
    await waitForTutorialPhase(page, "attack_intro");
    await expect(map.locator("[data-keyboard-cursor].attack-target-highlight")).toHaveAttribute("data-hex", targetKey!);
    await page.keyboard.press("Enter");
    await expect(page.locator("#battleAttackConfirm")).toBeVisible();
    await page.keyboard.down("Escape");
    await expect(page.locator("#battleAttackConfirm")).toBeHidden();
    await page.keyboard.down("Escape");
    await page.keyboard.up("Escape");
    await expect(map.locator("[data-keyboard-cursor].attack-target-highlight")).toHaveAttribute("data-hex", targetKey!);
    await page.keyboard.press("Enter");
    await expect(page.locator("#battleAttackConfirm")).toBeVisible();
  }
  await activateOrderControl(page.locator("#battleAttackConfirmAccept"), input);
  await waitForTutorialPhase(page, "spend_activation", 15_000);
  await expect(tutorialPanel(page)).toContainText("When Next Group is available");
  await activateOrderControl(page.locator(".enhanced-initiative-turn-controls .group-advance-btn"), input);
  await waitForTutorialPhase(page, "round_handoff", 15_000);
  await waitForTutorialPhase(page, "select_smoke_unit", 20_000);
  const smokeFormation = await clickGuidedHex(page, input);
  await waitForTutorialPhase(page, "smoke_demo");
  await expect(page.locator('#battleIntelOverlay [data-selection-action="laySmoke"]')).toBeVisible();
  await expectBattleTopRailToFit(page);
  await captureTutorialScreenshot(page, outputPath("smoke-order.png"));
  await activateOrderControl(page.locator('#battleIntelOverlay [data-selection-action="laySmoke"]'), input);
  if (input === "keyboard") await expect(page.getByRole("application", { name: "Battlefield" })).toBeFocused();
  const smokeTarget = page.locator("#battleMapCanvas .hex-cell.deployment-zone").first();
  await expect(smokeTarget).toBeVisible();
  await expectReducedMotionTargetColor(smokeTarget, 'rgb(246, 207, 122)');
  await activateBattleHex(page, smokeTarget, input);
  await expectSmokeEdgesReachable(page);
  await captureTutorialScreenshot(page, outputPath("smoke-edge.png"));
  await clickFirstAvailableEdge(page, input);
  await waitForTutorialPhase(page, "complete");
  await expect(page.locator("#battleActivityLogList")).toContainText("laid a smoke screen");
  await expect(tutorialPanel(page)).toContainText("Good luck, General Field Commander.");
  await expect(page.locator(".tutorial-skip-btn")).toBeHidden();
  await expectBattleTopRailToFit(page);
  await captureTutorialScreenshot(page, outputPath("tutorial-complete.png"));
  await continueTutorial(page, input);
  await expect(page.locator("#tutorialOverlayContainer")).toHaveClass(/hidden/);
  await expect(page.locator(".war-room-overlay:not(.hidden)")).toHaveCount(0);
  await expectBattleTopRailContent(page, outputPath("command-rail-settings.png"));
  await walkSidebarMiniTutorials(page, outputPath);
  if (input === "keyboard") {
    const formationHex = page.locator(`#battleMapCanvas [data-hex="${smokeFormation}"]`);
    if (!(await formationHex.evaluate(element => element.classList.contains("is-selected")))) {
      await activateBattleHex(page, formationHex, input);
    }
    const destination = page.locator("#battleMapCanvas .hex-cell.move-option-highlight").first();
    await expect(destination).toBeVisible();
    await activateBattleHex(page, destination, input);
    await expect(page.locator("#battleActivityLogList")).toContainText(`Unit moved from ${smokeFormation} to`);
    await page.screenshot({ path: outputPath("keyboard-independent-order.png") });
  }
}

test.describe("Training tutorial", () => {
  // Each viewport has its own fresh context, even if another viewport fails.
  test.describe.configure({ mode: "default" });

  const viewports = [
    { name: "wide desktop", width: 1680, height: 857 },
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 }
  ];

  for (const viewport of viewports) {
    test.describe(viewport.name, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.name === "mobile" });
      test(`walks through the complete first-turn command sequence on ${viewport.name}`, async ({ page, hasTouch }, testInfo) => {
        // Windows WebKit spends ~5s on its five stable-frame checks per native click.
        // The full 37-step journey includes all six briefs. Keep individual waits tight.
        const windowsWebKit = testInfo.project.name === "webkit" && process.platform === "win32";
        test.setTimeout(windowsWebKit ? 900_000 : testInfo.project.name === "webkit" ? 300_000 : 210_000);
        if (windowsWebKit) page.setDefaultTimeout(45_000);
        const browserMessages: string[] = [];
        page.on("pageerror", error => browserMessages.push(error.message));
        page.on("console", entry => {
          if (entry.type() === "error" || entry.type() === "warning") {
            browserMessages.push(`${entry.type()} ${entry.text()}`);
          }
        });
        try {
          const input = hasTouch ? "touch" : viewport.name === "desktop" ? "keyboard" : "mouse";
          await walkCompleteTutorial(page, (name) => testInfo.outputPath(name), input);
          expect(browserMessages).toEqual([]);
        } finally {
          const browserLog = testInfo.outputPath("browser-console.txt");
          await writeFile(browserLog, browserMessages.join("\n") || "No browser warnings or errors captured.");
          await testInfo.attach("browser warnings and errors", { path: browserLog, contentType: "text/plain" });
        }
      });
    });
  }
});
