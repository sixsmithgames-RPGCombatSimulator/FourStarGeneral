import type { CampaignEngagementContext, CampaignPendingEngagement } from "../../../core/campaignTypes";
import { hexDistance } from "../../../core/Hex";
import { getAllocationOption } from "../../../data/unitAllocation";
import {
  buildAllocationCaps, CAMPAIGN_AIR_UNIT_TYPES, CAMPAIGN_NAVAL_UNIT_TYPES,
  mapCampaignUnitToAllocationKey, sumForcePoolRpValue
} from "../campaignForceMapping";
import { campaignOffsetKeyToRuntimeHexKey } from "../orders/CampaignOrderService";
import { resolveCampaignFormationRecordPresentation } from "../formations/CampaignFormationPresentation";
import { getCampaignDefensiveWithdrawalBlocker } from "../control/CampaignBattleControlResolver";
import type { CampaignRuntimeState, CampaignScenarioDefinition } from "../runtime/campaignRuntimeTypes";
import type { CampaignEngagementCommitmentSelection } from "./CampaignEngagementLedgerTypes";

/** Identifies player-staged operations with an exact, durable ground force recommendation. */
export const CAMPAIGN_COMMAND_PLAN_TAG = "theater-command-plan";

/** Faction-safe queue entry for the theater command desk. */
export interface CampaignCommandEngagementSummary {
  readonly engagementId: string;
  readonly originHexKey: string | null;
  readonly targetHexKey: string;
  readonly kind: "attack" | "defense";
  readonly ownFormationCount: number;
  readonly ownFormationNames: readonly string[];
  readonly recommendation: string;
  readonly blockedReason: string | null;
  readonly withdrawalBlockedReason: string | null;
  readonly legacyResumeOnly: boolean;
}

/** One personal tactical command is available per three-hour campaign segment. */
export interface CampaignTacticalCommandAvailability {
  readonly available: boolean;
  readonly segment: number;
  readonly engagementId: string | null;
}

function formationIds(context: CampaignEngagementContext): string[] {
  return context.availableForces.flatMap((group) => group.formationIds ?? []);
}

function readPlayerGroundCandidates(runtime: CampaignRuntimeState, originHexKey: string): ReadonlySet<string> {
  const runtimeKey = campaignOffsetKeyToRuntimeHexKey(originHexKey);
  const tile = runtimeKey ? runtime.tiles[runtimeKey] : null;
  const candidates = new Set<string>();
  if (tile?.controller !== "Player") return candidates;
  const reservations = new Set(runtime.reservationOrder.flatMap((id) => {
    const reservation = runtime.reservations[id];
    return reservation?.kind === "formation" && reservation.status === "held"
      ? [reservation.poolKey] : [];
  }));
  for (const formationId of tile.formationIds) {
    const formation = runtime.formations[formationId];
    const unitType = formation?.campaignUnitType;
    const allocationKey = unitType ? mapCampaignUnitToAllocationKey(unitType) : null;
    if (formation?.faction === "Player" && formation.status === "ready"
      && formation.currentOrderId === null && unitType && allocationKey && allocationKey !== "supplyConvoy"
      && !CAMPAIGN_AIR_UNIT_TYPES.includes(unitType) && !CAMPAIGN_NAVAL_UNIT_TYPES.includes(unitType)
      && !reservations.has(`formation-id:${formationId}`)) candidates.add(formationId);
  }
  return candidates;
}

function assertAttackRoute(runtime: CampaignRuntimeState, origin: string, target: string): void {
  const sourceKey = campaignOffsetKeyToRuntimeHexKey(origin);
  const targetKey = campaignOffsetKeyToRuntimeHexKey(target);
  const source = sourceKey ? runtime.tiles[sourceKey] : null;
  const destination = targetKey ? runtime.tiles[targetKey] : null;
  if (source?.controller !== "Player" || !destination || destination.controller === "Player"
    || destination.controller === "Neutral" || hexDistance(source.hex, destination.hex) !== 1) {
    throw new Error("This approach no longer connects friendly ground to a neighboring opposing position. Choose a current front-line approach.");
  }
}

/** Narrows a legal attack to the ready forces at the displayed origin, with safe support allowances. */
export function buildCampaignCommandAttack(
  runtime: CampaignRuntimeState,
  engagement: CampaignPendingEngagement,
  currentContext: CampaignEngagementContext
): CampaignPendingEngagement {
  const origin = engagement.hexKeys[0];
  assertAttackRoute(runtime, origin, currentContext.battleHexKey);
  const allowed = readPlayerGroundCandidates(runtime, origin);
  // Individual campaign formation records are the authority; force summary counts can also contain units already locked elsewhere.
  const availableForces = currentContext.availableForces.flatMap((group) => {
    if (group.hexKey !== origin) return [];
    const selected = (group.formationIds ?? []).filter((id) => allowed.has(id));
    return selected.length ? [{ ...group, count: selected.length, formationIds: selected }] : [];
  });
  if (!availableForces.length) throw new Error("No ready, unreserved combat formation remains at this origin.");
  const value = sumForcePoolRpValue(availableForces);
  const combatCaps = buildAllocationCaps(availableForces);
  const allocationCaps = { ...combatCaps };
  for (const supportKey of ["shoreFireControlParty"]) {
    const cap = currentContext.allocationCaps[supportKey];
    if (cap > 0) allocationCaps[supportKey] = cap;
  }
  return {
    id: engagement.id,
    frontKey: currentContext.frontKey,
    objectiveKey: currentContext.objectiveKey,
    attacker: "Player",
    defender: currentContext.defender,
    hexKeys: [origin, currentContext.battleHexKey],
    tags: [...new Set([...engagement.tags, CAMPAIGN_COMMAND_PLAN_TAG])],
    context: {
      ...currentContext,
      availableForces,
      allocationCaps,
      playerForceValue: value,
      forceRatio: currentContext.enemyForceValue > 0 ? value / currentContext.enemyForceValue : Number.MAX_SAFE_INTEGER
    }
  };
}

/** Rechecks route, exact formation readiness, and other pending commitments before selecting a queued plan. */
export function assertCampaignCommandAttackAvailable(runtime: CampaignRuntimeState, engagement: CampaignPendingEngagement): void {
  if (!engagement.context || !engagement.tags.includes(CAMPAIGN_COMMAND_PLAN_TAG)) {
    throw new Error("This engagement has no current theater order. Plot a new attack from the map.");
  }
  const origin = engagement.hexKeys[0];
  const context = engagement.context;
  assertAttackRoute(runtime, origin, context.battleHexKey);
  const allowed = readPlayerGroundCandidates(runtime, origin);
  const recommended = formationIds(context);
  if (!recommended.length || recommended.some((id) => !allowed.has(id))) {
    throw new Error("The recommended formations are no longer all ready at this origin. Cancel this plan and plot it again.");
  }
  if (runtime.engagementOrder.some((id) => {
    if (id === engagement.id) return false;
    const other = runtime.engagements[id]?.engagement;
    return other?.attacker === "Player" && !!other.context
      && (other.context.battleHexKey === context.battleHexKey
        || formationIds(other.context).some((formationId) => recommended.includes(formationId)));
  })) {
    throw new Error("Another engagement already has this target or uses these formations. Choose another approach or cancel that plan.");
  }
}

/** Derives the field-command commitment from the exact queued recommendation. */
export function getCampaignCommandAttackAllocations(context: CampaignEngagementContext): CampaignEngagementCommitmentSelection[] {
  const quantities = new Map<string, number>();
  for (const group of context.availableForces) {
    const key = mapCampaignUnitToAllocationKey(group.unitType);
    if (!key) throw new Error(`The staged formation type ${group.unitType} cannot take part in this engagement.`);
    quantities.set(key, (quantities.get(key) ?? 0) + (group.formationIds?.length ?? 0));
  }
  return [...quantities].map(([allocationKey, quantity]) => {
    const option = getAllocationOption(allocationKey);
    if (!option) throw new Error(`The staged allocation ${allocationKey} has no tactical representation.`);
    return { allocationKey, quantity, category: option.category, unitRpCost: option.costPerUnit };
  });
}

/** Reads the persisted tactical command claim for this three-hour segment. */
export function readCampaignTacticalCommandAvailability(runtime: CampaignRuntimeState): CampaignTacticalCommandAvailability {
  const engagementId = runtime.engagementLedgerOrder.find((id) => (
    runtime.engagementLedger[id]?.personallyCommandedSegment === runtime.currentSegment
  )) ?? null;
  return { available: engagementId === null, segment: runtime.currentSegment, engagementId };
}

/** Projects only safe locations, friendly strength, and player-known resistance into headquarters. */
export function readCampaignCommandEngagements(runtime: CampaignRuntimeState, definition: CampaignScenarioDefinition): CampaignCommandEngagementSummary[] {
  return runtime.engagementOrder.flatMap((engagementId): CampaignCommandEngagementSummary[] => {
    const engagement = runtime.engagements[engagementId]?.engagement;
    const ledger = runtime.engagementLedger[engagementId];
    const context = engagement?.context;
    if (!engagement || !context || !ledger) return [];
    const defense = engagement.defender === "Player" && engagement.attacker !== "Player"
      && runtime.activeEngagementId === engagementId && ledger.package !== null;
    const theaterPlan = engagement.tags.includes(CAMPAIGN_COMMAND_PLAN_TAG);
    const legacyResumeOnly = engagement.attacker === "Player" && !theaterPlan && runtime.activeEngagementId === engagementId;
    const attack = engagement.attacker === "Player" && (theaterPlan || legacyResumeOnly);
    if (!defense && !attack) return [];
    let blockedReason: string | null = null;
    if (attack && !ledger.package && !legacyResumeOnly) {
      try {
        assertCampaignCommandAttackAvailable(runtime, engagement);
        if (runtime.activeEngagementId && runtime.activeEngagementId !== engagementId) {
          blockedReason = "Decide the active engagement before dispatching this attack.";
        }
      } catch (error) {
        blockedReason = error instanceof Error ? error.message : String(error);
      }
    }
    const threat = context.intelligenceBriefing?.resistanceBand ?? "unknown";
    const recommendation = legacyResumeOnly
      ? "Resume the existing tactical plan to review its forces and objective."
      : defense
      ? "Hold with the formations already committed here. Take tactical command if this position needs your attention."
      : threat === "heavy" || threat === "overwhelming" || threat === "unknown"
        ? `${threat === "unknown" ? "Enemy strength is unconfirmed." : `Reconnaissance reports ${threat} resistance.`} Review the report and consider taking tactical command before committing this force.`
        : "Dispatch the recommended formations from this position, or take command to choose the tactical force yourself.";
    const ownFormationIds = ledger.package
      ? ledger.package!.formationCommitments.filter((entry) => entry.faction === "Player").map((entry) => entry.formationId)
      : formationIds(context);
    const ownFormationNames = ownFormationIds.flatMap((id) => {
      const formation = runtime.formations[id];
      return formation?.faction === "Player" ? [resolveCampaignFormationRecordPresentation(formation).formationName] : [];
    });
    return [{
      engagementId,
      originHexKey: defense || legacyResumeOnly ? null : engagement.hexKeys[0],
      targetHexKey: context.battleHexKey,
      kind: defense ? "defense" : "attack",
      ownFormationCount: ownFormationIds.length,
      ownFormationNames,
      recommendation,
      blockedReason,
      withdrawalBlockedReason: defense ? getCampaignDefensiveWithdrawalBlocker(runtime, definition, ledger.package!) : null,
      legacyResumeOnly
    }];
  }).sort((left, right) => Number(right.kind === "defense") - Number(left.kind === "defense"));
}
