/** Source-backed visual regression; the complete journey remains a separate acceptance gate. */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { expectAirBriefArrow, expectTutorialArrow } from './support/tutorialArrowGeometry';
import { expectTutorialCardVisible } from './support/tutorialCardGeometry';
import type * as TutorialArrowFixture from './support/tutorialArrowFixture';
import type { TutorialPhase } from '../../src/state/TutorialState';

const source = new JSDOM(readFileSync(resolve('index.html'), 'utf8')).window.document;
const popup = source.getElementById('battlePopupLayer');
const battle = source.getElementById('battleScreen')?.cloneNode(false) as HTMLElement | undefined;
if (!popup || !battle) throw new Error('Shipped battle popup markup is missing.');
battle.classList.remove('hidden');
const styles = Array.from(source.querySelectorAll('style')).map(style => style.outerHTML).join('\n');
const component = buildSync({
  entryPoints: [resolve('tests/e2e/support/tutorialArrowFixture.ts')], bundle: true, write: false,
  platform: 'browser', format: 'iife', globalName: 'tutorialArrowFixture',
  define: { 'import.meta.url': JSON.stringify('http://tutorial-arrow.fixture/src/data/unitSpriteCatalog.ts'), 'import.meta.glob': 'undefined' }
}).outputFiles[0].text;

/** Test-owned binding; production exposes no new singleton or test hook. */
interface FixtureWindow extends Window { tutorialArrowFixture: typeof TutorialArrowFixture }

async function mount(page: Page, markup: string): Promise<void> {
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url === 'http://tutorial-arrow.fixture/') {
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8">${styles}</head><body>${markup}</body></html>` });
    }
    if (url === 'http://tutorial-arrow.fixture/src/assets/units/Aircraft_USA_B17.png') {
      return route.fulfill({ path: resolve('src/assets/units/Aircraft_USA_B17.png') });
    }
    return route.abort();
  });
  await page.goto('http://tutorial-arrow.fixture/');
  await page.addScriptTag({ content: component });
}

async function openAirBrief3(page: Page, withStrikeWing = false): Promise<void> {
  await mount(page, `<div id="app">${battle!.outerHTML}${popup!.outerHTML}</div>`);
  await page.evaluate(populated => (window as unknown as FixtureWindow).tutorialArrowFixture.mountAirBrief(populated), withStrikeWing);
  await expect(page.locator('.tutorial-step-indicator')).toHaveText('Air Brief 1 of 4');
  await page.locator('.tutorial-action-btn').click();
  await expect(page.locator('.tutorial-step-indicator')).toHaveText('Air Brief 2 of 4');
  await page.locator('[data-air-mission-tab]').first().click();
  await expect(page.locator('.tutorial-step-indicator')).toHaveText('Air Brief 3 of 4');
}

test.afterEach(async ({ page }) => {
  await page.evaluate(() => (window as unknown as Partial<FixtureWindow>).tutorialArrowFixture?.dispose());
});

for (const viewport of [{ width: 1680, height: 857 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`populated sortie is readable during Air Brief 3 at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await openAirBrief3(page, true);
    const sortie = page.locator('[data-air-sortie-board] .air-sortie-row');
    await expect(sortie).toHaveCount(1);
    await expect(sortie).toContainText(/Bomber/);
    await expect.poll(() => sortie.locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expectTutorialCardVisible(page, sortie);
    await expect(page.locator('.tutorial-action-btn')).toHaveText('Show Operations Log');
    await page.screenshot({ path: info.outputPath('ready-bomber-sortie.png'), animations: 'disabled' });
  });

  test(`Air Brief 3 painted arrow ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await openAirBrief3(page);
    await page.screenshot({ path: info.outputPath('air-brief-3.png'), animations: 'disabled', scale: 'css' });
    await expectAirBriefArrow(page);
    // Include the actual arrow beyond the panel's border and the highlighted content in the reference.
    await expect(page).toHaveScreenshot(`air-brief-3-${viewport.width}.png`, {
      animations: 'disabled', scale: 'css', maxDiffPixels: 0
    });
    await page.locator('.tutorial-action-btn').click();
    await expect(page.locator('.tutorial-step-indicator')).toHaveText('Air Brief 4 of 4');
    await page.locator('.tutorial-action-btn').click();
    await expect(page.locator('#tutorialOverlayContainer')).toHaveClass(/hidden/);
  });
}

const placements: { phase: TutorialPhase; target: string; style: string; direction: 'left' | 'right' | 'up' | 'down' }[] = [
  { phase: 'budget_overview', target: 'id="precombatBudgetPanel"', style: 'left:80px;top:350px', direction: 'left' },
  { phase: 'select_infantry', target: 'type="button" data-key="infantry" data-action="increment"', style: 'right:80px;top:350px', direction: 'right' },
  { phase: 'mission_briefing', target: 'class="battle-map-header"', style: 'left:650px;bottom:100px', direction: 'down' }
];

for (const placement of placements) {
  test(`flipped ${placement.phase} arrow follows final layout`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const tag = placement.phase === 'select_infantry' ? 'button' : 'div';
    await mount(page, `<${tag} ${placement.target} data-arrow-test-target style="position:fixed;width:120px;height:60px;${placement.style}">Target</${tag}>`);
    await page.evaluate(phase => (window as unknown as FixtureWindow).tutorialArrowFixture.mountAnchoredStep(phase), placement.phase);
    await expectTutorialArrow(page, placement.direction);
    // Moving the existing target exercises the real mutation observer, not another render entry point.
    const unflipped = { left: 'right', right: 'left', up: 'down', down: 'up' } as const;
    await page.locator('[data-arrow-test-target]').evaluate((target, direction) => {
      Object.assign((target as HTMLElement).style, {
        right: 'auto', bottom: 'auto',
        left: direction === 'left' ? '1000px' : direction === 'right' ? '200px' : '650px',
        top: direction === 'up' ? '650px' : direction === 'down' ? '100px' : '350px'
      });
    }, placement.direction);
    await expectTutorialArrow(page, unflipped[placement.direction]);
  });
}

test('Air Brief 3 resizes without changing the step or leaving a stale arrow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAirBrief3(page);
  await expectAirBriefArrow(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAirBriefArrow(page);
  await page.setViewportSize({ width: 1680, height: 857 });
  await expectAirBriefArrow(page);
  await expect(page.locator('.tutorial-step-indicator')).toHaveText('Air Brief 3 of 4');
});

test('painted-arrow assertion rejects an opposite-facing triangle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAirBrief3(page);
  // A stylesheet mutation remains effective even when the real layout observer runs again.
  await page.addStyleTag({ content: `
    .tutorial-arrow-left { border-right-color: transparent !important; border-left: 14px solid rgba(245,196,109,.35) !important; }
    .tutorial-arrow-right { border-left-color: transparent !important; border-right: 14px solid rgba(245,196,109,.35) !important; }
    .tutorial-arrow-up { border-bottom-color: transparent !important; border-top: 14px solid rgba(245,196,109,.35) !important; }
    .tutorial-arrow-down { border-top-color: transparent !important; border-bottom: 14px solid rgba(245,196,109,.35) !important; }
  ` });
  await expect(expectAirBriefArrow(page)).rejects.toThrow(/painted triangle/);
});

test('missing targets and top-docked battle prompts do not display an orphan arrow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mount(page, '<div id="precombatBudgetPanel" style="position:fixed;left:80px;top:350px;width:120px;height:60px">Budget</div>');
  await page.evaluate(() => (window as unknown as FixtureWindow).tutorialArrowFixture.mountAnchoredStep('budget_overview'));
  await page.locator('#precombatBudgetPanel').evaluate(target => target.remove());
  await expect(page.locator('.tutorial-arrow')).toBeHidden();
  await page.evaluate(() => {
    (window as unknown as FixtureWindow).tutorialArrowFixture.dispose();
    (window as unknown as FixtureWindow).tutorialArrowFixture.mountAnchoredStep('initiative_order');
  });
  await expect(page.locator('.tutorial-arrow')).toBeHidden();
  await page.evaluate(() => {
    (window as unknown as FixtureWindow).tutorialArrowFixture.dispose();
    (window as unknown as FixtureWindow).tutorialArrowFixture.mountAnchoredStep('place_units');
  });
  await expect(page.locator('.tutorial-arrow')).toBeHidden();
});

test('reduced motion keeps the tutorial prompt and spotlight still', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mount(page, '<div id="precombatBudgetPanel" style="position:fixed;left:1000px;top:350px;width:120px;height:60px">Budget</div>');
  await page.evaluate(() => (window as unknown as FixtureWindow).tutorialArrowFixture.mountAnchoredStep('budget_overview'));

  const prompt = page.locator('.tutorial-panel');
  const spotlight = page.locator('.tutorial-spotlight');
  await expect(prompt).toHaveCSS('animation-name', 'tutorialSlideIn');
  await expect(spotlight).toHaveCSS('animation-name', 'tutorialPulse');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(prompt).toHaveCSS('animation-name', 'none');
  await expect(spotlight).toHaveCSS('animation-name', 'none');
  await expect(spotlight).toBeVisible();
  await expect(spotlight).toHaveCSS('left', '992px');
  await expect(spotlight).toHaveCSS('width', '136px');
  await expectTutorialArrow(page, 'right');
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`the fire report has priority over the tutorial at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const report = source.getElementById('battleAttackConfirm');
    if (!report) throw new Error('Shipped fire report markup is missing.');
    await mount(page, `<div id="app">${battle!.outerHTML}${report.outerHTML}</div>`);
    await page.evaluate(() => (window as unknown as FixtureWindow).tutorialArrowFixture.mountAnchoredStep('attack_intro'));

    const prompt = page.locator('.tutorial-panel');
    const modal = page.locator('#battleAttackConfirm');
    await expect(prompt).toBeVisible();
    // Exercise the shipped modal styles with the same visibility transition as a selected target.
    await modal.evaluate(dialog => dialog.classList.remove('hidden'));
    await expect(modal).toBeVisible();
    await expect(prompt).toBeHidden();
    await expect(modal.locator('.battle-dialog__surface')).toBeInViewport({ ratio: 1 });
    await expect(modal.getByRole('heading', { name: 'Confirm Attack' })).toBeInViewport();
    await expect(modal.getByRole('button', { name: 'Attack', exact: true })).toBeInViewport();
    await page.screenshot({ path: info.outputPath('fire-report.png') });

    await modal.evaluate(dialog => dialog.classList.add('hidden'));
    await expect(prompt).toBeVisible();
    await expect(prompt.getByRole('heading', { name: 'Fire Orders' })).toBeVisible();
  });

  test(`the OPS report fits beside its brief at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const commandPost = source.getElementById('warRoomOverlay');
    if (!commandPost) throw new Error('Shipped command post markup is missing.');
    await mount(page, `<div id="app">${battle!.outerHTML}${commandPost.outerHTML}</div>`);
    await page.evaluate(() => (window as unknown as FixtureWindow).tutorialArrowFixture.mountOpsBrief());

    await page.getByRole('button', { name: 'Show Reports' }).click();
    const folder = page.getByRole('button', { name: 'Requisitions', exact: true });
    await expectTutorialCardVisible(page, folder);
    const folderBounds = await folder.boundingBox();
    const commandStrip = await page.locator('[data-war-room-command-strip]').boundingBox();
    expect(folderBounds!.y).toBeGreaterThan(commandStrip!.y + commandStrip!.height);
    await folder.click();
    await expect(page.getByRole('heading', { name: 'Read The Report' })).toBeVisible();
    const report = page.locator('#warRoomDetail');
    await expect(report).toHaveCSS('position', 'absolute');
    await expectTutorialCardVisible(page, report);
    const requests = report.getByRole('table');
    await expect(requests.getByRole('columnheader')).toHaveText(['Item', 'Qty', 'Status', 'Requested By', 'Updated']);
    await expect(requests.getByRole('rowheader')).toHaveText(['155mm Artillery Shells (500 rounds)', 'Fuel Drums (200 units)']);
    const body = report.locator('#warRoomDetailBody');
    for (const scroller of [report, body]) {
      await expect.poll(() => scroller.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    }
    await page.screenshot({ path: info.outputPath('ops-report.png') });

    if (viewport.width === 390) {
      const close = report.getByRole('button', { name: 'Close details' });
      const beforeScroll = await close.boundingBox();
      await expect(requests.locator('.war-room-requisition-field').first()).toBeVisible();
      await body.evaluate(element => { element.scrollTop = element.scrollHeight; });
      await expect.poll(() => body.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      await expect(requests.getByRole('cell', { name: '2024-10-18T09:30:00Z' })).toBeInViewport();
      expect(await close.boundingBox()).toEqual(beforeScroll);
      await page.screenshot({ path: info.outputPath('ops-report-scrolled.png') });
      await close.click();
      await expect(report).toBeHidden();
    }
  });
}
