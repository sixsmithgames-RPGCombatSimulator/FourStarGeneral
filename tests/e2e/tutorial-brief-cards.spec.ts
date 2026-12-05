import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { expectTutorialCardVisible } from './support/tutorialCardGeometry';
import type * as BriefCardFixture from './support/tutorialBriefCardFixture';

const source = new JSDOM(readFileSync(resolve('index.html'), 'utf8')).window.document;
const popup = source.getElementById('battlePopupLayer');
if (!popup) throw new Error('Shipped popup markup is missing.');
const styles = Array.from(source.querySelectorAll('style'), style => style.outerHTML).join('\n');
const component = buildSync({
  entryPoints: [resolve('tests/e2e/support/tutorialBriefCardFixture.ts')], bundle: true, write: false,
  platform: 'browser', format: 'iife', globalName: 'briefCardFixture',
  define: { 'import.meta.url': JSON.stringify('http://tutorial-convoy.fixture/src/data/unitSpriteCatalog.ts'), 'import.meta.glob': 'undefined' }
}).outputFiles[0].text;
interface FixtureWindow extends Window { briefCardFixture: typeof BriefCardFixture }

test.afterEach(async ({ page }) => {
  await page.evaluate(() => (window as unknown as Partial<FixtureWindow>).briefCardFixture?.dispose());
});

for (const state of ['none', 'quiet', 'visible'] as const) {
  test(`Recon brief spotlights the real contact or empty report at 390px (${state})`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/*', route => route.request().url() === 'http://tutorial-convoy.fixture/'
      ? route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8">${styles}</head><body>${popup!.outerHTML}</body></html>` })
      : route.abort());
    await page.goto('http://tutorial-convoy.fixture/');
    await page.addScriptTag({ content: component });
    await page.evaluate(report => (window as unknown as FixtureWindow).briefCardFixture.mountRecon(report), state);
    await page.locator('.tutorial-action-btn').click();
    await expect(page.locator('.tutorial-step-indicator')).toHaveText('Recon Brief 2 of 3');
    if (state === 'none') await expect(page.locator('.recon-report-empty.tutorial-highlight')).toBeVisible();
    await page.locator('.tutorial-action-btn').click();
    await expect(page.locator('.tutorial-step-indicator')).toHaveText('Recon Brief 3 of 3');
    const target = page.locator('.battle-popup .tutorial-highlight');
    await expect(target).toHaveCount(1);
    await expect(target).toHaveClass(state === 'none' ? /recon-report-empty/ : state === 'quiet' ? /recon-target-card--quiet/ : /recon-contact-item/);
    await expectTutorialCardVisible(page, target);
    if (state === 'quiet') {
      const mutations = await page.evaluate(async () => {
        const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
        await nextFrame();
        await nextFrame();
        let count = 0;
        const observer = new MutationObserver(records => { count += records.length; });
        observer.observe(document.body, { subtree: true, attributes: true });
        for (let frame = 0; frame < 4; frame++) await nextFrame();
        observer.disconnect();
        return count;
      });
      expect(mutations, 'A stable spotlight must not continually rewrite the tutorial or target.').toBe(0);
    }
    await page.screenshot({ path: info.outputPath('recon-contact-report.png'), animations: 'disabled' });
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
  for (const count of [0, 1, 2]) {
    test(`convoy brief keeps ${count} convoys separate from care teams at ${viewport.width}px`, async ({ page }, info) => {
      await page.setViewportSize(viewport);
      await page.route('**/*', route => route.request().url() === 'http://tutorial-convoy.fixture/'
        ? route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8">${styles}</head><body>${popup!.outerHTML}</body></html>` })
        : route.abort());
      await page.goto('http://tutorial-convoy.fixture/');
      await page.addScriptTag({ content: component });
      await page.evaluate(total => (window as unknown as FixtureWindow).briefCardFixture.mountConvoys(total, total === 0), count);
      for (const step of [1, 2, 3]) {
        await expect(page.locator('.tutorial-step-indicator')).toHaveText(`Logistics Brief ${step} of 4`);
        if (step === 2 && count === 0) {
          const board = page.locator('.battle-popup[data-popup-key="logistics"]');
          const stocks = board.locator('[data-logistics-resource="ammo"].tutorial-highlight');
          await expect(board).toBeInViewport({ ratio: 0.99 });
          await expectTutorialCardVisible(page, stocks);
          await expect(stocks.locator('dt')).toHaveText(['On Units', 'On Convoys', 'Depot', 'Burn / Turn', 'Outlook']);
          await page.screenshot({ path: info.outputPath('ammo-stocks.png'), animations: 'disabled' });
        }
        await page.locator('.tutorial-action-btn').click();
      }
      await expect(page.locator('.tutorial-step-indicator')).toHaveText('Logistics Brief 4 of 4');
      const target = page.locator('[data-logistics-convoys] > .tutorial-highlight');
      await expect(target).toHaveCount(1);
      await expect(target).toContainText(count ? 'Convoy 1' : 'No active convoys.');
      await expect(page.locator('[data-logistics-care-teams] .logistics-convoy-item')).toHaveCount(2);
      await expect(page.locator('[data-logistics-care-teams] .tutorial-highlight')).toHaveCount(0);
      await expectTutorialCardVisible(page, target);
      await page.screenshot({ path: info.outputPath('convoy-brief.png'), animations: 'disabled' });
      if (viewport.width === 390) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.setViewportSize(viewport);
        await expectTutorialCardVisible(page, target);
      }
      await page.locator('.tutorial-action-btn').click();
      await expect(page.locator('#tutorialOverlayContainer')).toHaveClass(/hidden/);
      expect(await page.locator('[data-popup-body]').evaluate(element => getComputedStyle(element, '::after').content))
        .toBe('none');
    });
  }
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1680, height: 857 }]) {
  test(`roster readiness card stays readable at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.route('**/*', route => route.request().url() === 'http://tutorial-convoy.fixture/'
      ? route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8">${styles}</head><body>${popup!.outerHTML}</body></html>` })
      : route.abort());
    await page.goto('http://tutorial-convoy.fixture/');
    await page.addScriptTag({ content: component });
    await page.evaluate(() => (window as unknown as FixtureWindow).briefCardFixture.mountRoster());
    await expect(page.locator('.tutorial-step-indicator')).toHaveText('Roster Brief 1 of 4');
    await page.locator('.tutorial-action-btn').click();
    await expect(page.locator('.tutorial-step-indicator')).toHaveText('Roster Brief 2 of 4');
    const target = page.locator('[data-roster-list="frontline"] .army-roster-entry').first();
    await expectTutorialCardVisible(page, target);
    await page.screenshot({ path: info.outputPath('roster-brief.png'), animations: 'disabled' });
    await page.locator('.tutorial-skip-btn').click();
    await expect(page.locator('#tutorialOverlayContainer')).toHaveClass(/hidden/);
    expect(await page.locator('[data-popup-body]').evaluate(element => getComputedStyle(element, '::after').content)).toBe('none');
  });
}
