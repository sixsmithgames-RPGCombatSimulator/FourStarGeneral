import { TutorialOverlay } from '../../../src/ui/components/TutorialOverlay';
import { ensureTutorialState, type TutorialPhase } from '../../../src/state/TutorialState';
import { SIDEBAR_MINI_TUTORIAL_EVENT } from '../../../src/data/sidebarMiniTutorials';
import { createSampleWarRoomData } from '../../../src/data/warRoomTypes';
import { WarRoomOverlay } from '../../../src/ui/components/WarRoomOverlay';
import { mountAirReadinessFixture, disposeAirReadinessFixture } from './airReadinessFixture';

let overlay: TutorialOverlay | null = null;
let warRoom: WarRoomOverlay | null = null;

/** Mount the real Air board and tutorial; subsequent brief transitions use real buttons. */
export function mountAirBrief(withStrikeWing = false): void {
  mountAirReadinessFixture(withStrikeWing);
  overlay = new TutorialOverlay();
  overlay.initialize();
  document.dispatchEvent(new CustomEvent(SIDEBAR_MINI_TUTORIAL_EVENT, { detail: { key: 'airSupport' } }));
}

/** Mount the real command post and open its authored brief. */
export function mountOpsBrief(): void {
  warRoom = new WarRoomOverlay({ dataProvider: { getSnapshot: createSampleWarRoomData } });
  warRoom.open();
  overlay = new TutorialOverlay();
  overlay.initialize();
  document.dispatchEvent(new CustomEvent(SIDEBAR_MINI_TUTORIAL_EVENT, { detail: { key: 'baseOperations' } }));
}

/** Isolated layout contract using authored steps, not a replacement positioning implementation. */
export function mountAnchoredStep(phase: TutorialPhase): void {
  overlay = new TutorialOverlay();
  overlay.initialize();
  ensureTutorialState().jumpToPhase(phase);
}

/** Dispose subscriptions and observers before the browser context is released. */
export function dispose(): void {
  overlay?.dispose();
  overlay = null;
  warRoom?.dispose();
  warRoom = null;
  ensureTutorialState().endTutorial();
  disposeAirReadinessFixture();
}
