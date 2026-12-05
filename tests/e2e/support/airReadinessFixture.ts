import { PopupManager } from '../../../src/ui/components/PopupManager';
import { ensureBattleState } from '../../../src/state/BattleState';
import { normalizeScenarioSource } from '../../../src/data/scenarioNormalizer';
import scenarioSource from '../../../src/data/scenario01.json';
import unitTypes from '../../../src/data/unitSystem/derivedUnitTypes';
import terrainSource from '../../../src/data/terrain.json';
import type { TerrainDictionary } from '../../../src/core/types';

let manager: PopupManager | null = null;

/** Exercise the real popup and sidebar renderer with authored data, without starting a battle. */
export function mountAirReadinessFixture(withStrikeWing = false): void {
  const scenario = normalizeScenarioSource(scenarioSource, { turnLimit: scenarioSource.turnLimit });
  const playerSide = scenario.sides.Player;
  if (withStrikeWing) playerSide.units.push({ type: 'Bomber', unitId: 'brief-strike-wing', hex: { q: 5, r: 5 },
    strength: 100, experience: 0, ammo: 4, fuel: 60, entrench: 0, facing: 'SE', preDeployed: true });
  ensureBattleState().initializeEngine({
    scenario, unitTypes,
    // Authored terrain JSON supplies the production dictionary; JSON does not retain its key union.
    terrain: terrainSource as TerrainDictionary,
    playerSide, botSide: scenario.sides.Bot
  });
  if (withStrikeWing) ensureBattleState().ensureGameEngine().beginDeployment();
  manager = new PopupManager();
  manager.openPopup('airSupport');
}

/** Release the actual manager's subscriptions and DOM after each isolated fixture. */
export function disposeAirReadinessFixture(): void {
  manager?.dispose();
  manager = null;
}
