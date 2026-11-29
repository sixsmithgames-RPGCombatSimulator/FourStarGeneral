import type { CampaignMissionType } from "../../../core/campaignTypes";
import type { PersonnelStatusPool, VehicleStatusPool } from "../../../core/types";
import { getAllocationOption } from "../../../data/unitAllocation";
import { assertCampaignBattlePackage } from "../engagements/CampaignEngagementLedgerService";
import type { CampaignBattlePackage, CampaignFormationCommitment } from "../engagements/CampaignEngagementLedgerTypes";
import type { CampaignFormationSupply } from "../formations/campaignFormationTypes";
import { campaignOffsetKeyToRuntimeHexKey } from "../orders/CampaignOrderService";
import { computeCampaignContentHash, createStableCampaignRecordId } from "../runtime/CampaignCanonical";
import type { CampaignRandom } from "../runtime/CampaignRandom";
import { computeCampaignBattleResultIntegrity } from "./CampaignBattleResultExtractor";
import {
  CAMPAIGN_BATTLE_RESULT_PACKAGE_VERSION, type CampaignBattleResultOutcome,
  type CampaignBattleResultPackage, type CampaignFormationBattleDelta, type CampaignResourceDelta
} from "./CampaignBattleResultTypes";

/** Inspectable scenario tuning. Fortification bonus is scaled by the frozen facility condition. */
const DEFENSIVE_ADVANTAGE: Readonly<Partial<Record<CampaignMissionType, number>>> = {
  fortifiedAssault: 0.5, lineAssault: 0.25, portAssault: 0.2
};

function commitmentPower(commitment: CampaignFormationCommitment): number {
  if (commitment.allocationKey === "supplyConvoy") return 0;
  const option = getAllocationOption(commitment.allocationKey);
  if (!option) throw new Error(`Unknown formation allocation ${commitment.allocationKey}.`);
  const { readiness, cohesion, fatigue, supply } = commitment.before;
  const ordnance = supply.ammo > 0 ? 1 : 0.55;
  return option.costPerUnit * (readiness / 100) * (0.5 + cohesion / 200) * (1 - fatigue / 200) * ordnance;
}

function personnelTotal(pools: Readonly<Record<string, PersonnelStatusPool>>): number {
  return Object.values(pools).reduce((total, pool) => total + pool.fit + pool.injured + pool.wounded + pool.severelyWounded, 0);
}

function equipmentTotals(pools: Readonly<Record<string, VehicleStatusPool>>): Record<string, number> {
  return Object.fromEntries(Object.entries(pools).map(([key, pool]) => [key, pool.operational + pool.damaged + pool.disabled]));
}

function resultForFormation(
  commitment: CampaignFormationCommitment,
  result: CampaignBattleResultOutcome,
  opposingShare: number,
  contested: boolean,
  withdrawalHex: string | null
): CampaignFormationBattleDelta {
  const before = commitment.before;
  const lost = (result === "attackerVictory" && commitment.role === "defender")
    || (result === "defenderVictory" && commitment.role === "attacker");
  // Relative force pressure controls the cost. A losing side takes more wear even when the battle is delegated.
  const pressure = contested ? opposingShare * (lost ? 1.25 : 0.8) : 0;
  const personnel = structuredClone(before.personnel);
  for (const pool of Object.values(personnel)) {
    const casualties = Math.floor(pool.fit * pressure * 0.1);
    const fatal = Math.floor(casualties * 0.2);
    pool.fit -= casualties;
    pool.killed += fatal;
    pool.wounded += casualties - fatal;
  }
  const equipment = structuredClone(before.equipment);
  for (const pool of Object.values(equipment)) {
    const disabled = Math.floor(pool.operational * pressure * 0.12);
    pool.operational -= disabled;
    pool.disabled += disabled;
  }
  const spending: CampaignFormationSupply = {
    ammo: contested ? Math.min(before.supply.ammo, Math.max(1, Math.ceil(before.supply.ammo * 0.18))) : 0,
    fuel: withdrawalHex ? 0 : Math.min(before.supply.fuel, commitment.role === "attacker" ? 2 : 1),
    rations: withdrawalHex ? 0 : Math.min(before.supply.rations, 1),
    parts: 0
  };
  const fatigue = withdrawalHex ? before.fatigue : Math.min(100, before.fatigue + 3 + Math.round(pressure * 10));
  return {
    campaignFormationId: commitment.formationId, tacticalUnitId: commitment.tacticalUnitId,
    faction: commitment.faction, role: commitment.role, sourceHexKey: commitment.sourceHexKey,
    beforeStateHash: commitment.beforeStateHash, tacticalDisposition: "deployed", committedElementIds: [commitment.tacticalUnitId],
    personnelBefore: personnelTotal(before.personnel), personnelAfter: personnelTotal(personnel),
    personnelStatusBefore: structuredClone(before.personnel), personnelStatusAfter: personnel,
    equipmentBefore: equipmentTotals(before.equipment), equipmentAfter: equipmentTotals(equipment),
    equipmentStatusBefore: structuredClone(before.equipment), equipmentStatusAfter: equipment,
    readinessModel: structuredClone(before.readinessModel),
    readinessBefore: before.readiness, readinessAfter: Math.max(0, before.readiness - Math.round(pressure * 12)),
    cohesionBefore: before.cohesion, cohesionAfter: Math.max(0, before.cohesion - Math.round(pressure * 14)),
    fatigueBefore: before.fatigue, fatigueAfter: fatigue, fatigueGained: fatigue - before.fatigue,
    experienceBefore: structuredClone(before.experience),
    experienceAfter: { ...before.experience, earned: before.experience.earned + (contested ? 1 : 0), battles: before.experience.battles + (withdrawalHex ? 0 : 1) },
    experienceGained: contested ? 1 : 0,
    supplyBefore: structuredClone(before.supply),
    supplyAfter: {
      ammo: before.supply.ammo - spending.ammo, fuel: before.supply.fuel - spending.fuel,
      rations: before.supply.rations - spending.rations, parts: before.supply.parts - spending.parts
    },
    status: commitment.role === "defender" && commitment.sourceHexKey === withdrawalHex ? "withdrew" : "survived"
  };
}

/** Resolves frozen ground commitments without opening the tactical map or drawing other campaign RNG streams. */
export function resolveCampaignDelegatedBattle(
  untrustedPackage: CampaignBattlePackage,
  random: CampaignRandom,
  mode: NonNullable<CampaignBattleResultPackage["resolutionMode"]> = "delegated"
): CampaignBattleResultPackage {
  const pkg = assertCampaignBattlePackage(untrustedPackage);
  if (pkg.supportCommitments.length) {
    throw new Error("This package includes tactical support assignments. Take tactical command to use them.");
  }
  const withdrawing = mode === "defensiveWithdrawal";
  const withdrawalHex = withdrawing ? campaignOffsetKeyToRuntimeHexKey(pkg.context.battleHexKey) : null;
  if (withdrawing && (!withdrawalHex || pkg.context.defender !== "Player" || pkg.context.attacker === "Player")) {
    throw new Error("Only the garrison of a friendly position under enemy attack can withdraw.");
  }
  const attackers = pkg.formationCommitments.filter((entry) => entry.role === "attacker");
  const defenders = pkg.formationCommitments.filter((entry) => entry.role === "defender");
  const attack = attackers.reduce((total, entry) => total + commitmentPower(entry), 0);
  const defenseBonus = (DEFENSIVE_ADVANTAGE[pkg.context.missionType] ?? 0.1) * (pkg.context.infrastructureEffectiveness ?? 1);
  const defense = defenders.reduce((total, entry) => total + commitmentPower(entry), 0) * (1 + defenseBonus);
  const attackMultiplier = withdrawing ? 1 : random.range("delegatedCombat", 0.9, 1.1);
  const balance = attack * attackMultiplier / Math.max(1, defense);
  // Yielding the hex has the same operational placement as an attacker victory. The signed mode records that no battle was fought.
  const result: CampaignBattleResultOutcome = withdrawing || balance > 1.15
    ? "attackerVictory" : balance < 0.85 ? "defenderVictory" : "stalemate";
  const contested = !withdrawing && defenders.length > 0;
  const strength = Math.max(1, attack + defense);
  const formationDeltas = pkg.formationCommitments.map((entry) => resultForFormation(
    entry, result, (entry.role === "attacker" ? defense : attack) / strength, contested, withdrawalHex
  ));
  const resourcesConsumed: Record<string, CampaignResourceDelta> = {};
  for (const faction of [pkg.context.attacker, pkg.context.defender]) {
    const spent = formationDeltas.filter((delta) => delta.faction === faction).reduce((totals, delta) => ({
      ammo: totals.ammo + delta.supplyBefore.ammo - delta.supplyAfter.ammo,
      fuel: totals.fuel + delta.supplyBefore.fuel - delta.supplyAfter.fuel,
      rations: totals.rations + delta.supplyBefore.rations - delta.supplyAfter.rations,
      parts: totals.parts + delta.supplyBefore.parts - delta.supplyAfter.parts
    }), { ammo: 0, fuel: 0, rations: 0, parts: 0 });
    resourcesConsumed[faction] = { faction, ...spent, reservedRequisitionPoints: 0, reservedAirSorties: 0, battleRequisitionPointsSpent: 0 };
  }
  const tacticalStateHash = computeCampaignContentHash({ mode, packageId: pkg.packageId, result, attackMultiplier, formationDeltas });
  const unsigned: Omit<CampaignBattleResultPackage, "integrityHash"> = {
    packageVersion: CAMPAIGN_BATTLE_RESULT_PACKAGE_VERSION, resolutionMode: mode,
    battlePackageId: pkg.packageId, battlePackageIntegrityHash: pkg.integrityHash,
    campaignId: pkg.campaignId, scenarioKey: pkg.scenarioKey, engagementId: pkg.engagementId,
    campaignRevision: pkg.committedRevision,
    resolutionId: createStableCampaignRecordId("battle-resolution", pkg.packageId, tacticalStateHash),
    result, endedAtTacticalTurn: 1, tacticalStateHash, formationDeltas, resourcesConsumed,
    objectiveResults: [], supportDeltas: [], infrastructureDamage: [], observedEvidenceByFaction: {}, honorsRecommended: []
  };
  return { ...unsigned, integrityHash: computeCampaignBattleResultIntegrity({ ...unsigned, integrityHash: "" }) };
}
