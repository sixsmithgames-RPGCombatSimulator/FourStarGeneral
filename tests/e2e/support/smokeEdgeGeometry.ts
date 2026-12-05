import { expect, type Page } from '@playwright/test';

/** Check each visible SVG hit region and the space surrounding the opened smoke picker. */
export async function expectSmokeEdgesReachable(page: Page): Promise<void> {
  const preview = page.locator('#battleFortificationFacing:not(.hidden) .fortification-facing-preview-svg');
  const edges = preview.locator('[data-fortification-edge][aria-disabled="false"]');
  await expect(preview).toBeInViewport({ ratio: 1 });
  await expect(edges).toHaveCount(6);

  await expect.poll(async () => edges.evaluateAll(paths => {
    const prompt = document.querySelector('.tutorial-panel.tutorial-phase-smoke_demo')?.getBoundingClientRect();
    const picker = paths[0]?.closest('.battle-dialog__surface')?.getBoundingClientRect();
    const blocksPicker = !prompt || !picker || (prompt.left < picker.right && prompt.right > picker.left
      && prompt.top < picker.bottom && prompt.bottom > picker.top);
    const blockedEdges = paths.flatMap(element => {
      if (!(element instanceof SVGPathElement)) return ['Invalid edge path'];
      const matrix = element.getScreenCTM();
      if (!matrix) return ['Missing edge geometry'];
      const point = element.getPointAtLength(element.getTotalLength() / 2).matrixTransform(matrix);
      return document.elementFromPoint(point.x, point.y) === element ? [] : [element.dataset.fortificationEdge];
    });
    return { blocksPicker, blockedEdges };
  }), { message: 'The smoke prompt must clear the picker and all six legal edges must receive pointer hits.' })
    .toEqual({ blocksPicker: false, blockedEdges: [] });
}
