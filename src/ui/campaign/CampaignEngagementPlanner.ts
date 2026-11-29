import type { CampaignEngagementRoute } from "../../rendering/CampaignEngagementRoute";
import type { CampaignSituationFrontAssessment, CampaignSituationFrontTargetAssessment } from "./CampaignSituationWorkspaceProjection";
import type { CampaignEngagementContext } from "../../core/campaignTypes";
import { MISSION_TYPE_LABELS } from "../../game/campaign/EngagementContextBuilder";

/** Safe, player-visible inputs for the pre-commitment attack planner. */
export interface CampaignEngagementPlannerInput {
  readonly assessment: CampaignSituationFrontAssessment;
  readonly resolveLocationLabel: (hexKey: string) => string;
  readonly mode: "front" | "position";
}

function escapeText(value: string): string {
  return value.replace(/[&<>"']/g, (character: string): string => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character] ?? character));
}

/** Projects only the public geography and the player's assessed intelligence from a tactical context. */
export function projectCampaignAttackTarget(
  context: CampaignEngagementContext, originHexKey: string | undefined, approachLabel: string
): CampaignSituationFrontTargetAssessment {
  const briefing = context.intelligenceBriefing;
  return {
    targetHexKey: context.battleHexKey, originHexKey, approachLabel,
    missionLabel: MISSION_TYPE_LABELS[context.missionType], roleLabel: "Allied attack · German defense",
    contactCount: briefing?.contacts.length ?? 0, resistanceBand: briefing?.resistanceBand ?? "unknown",
    confidenceBand: briefing?.confidenceBand ?? "none", explicitUnknowns: briefing?.explicitUnknowns ?? []
  };
}

/** A single legal edge is preselected. A multi-edge attack requires an explicit target. */
export function assessCampaignAttackTargets(
  targets: readonly CampaignSituationFrontTargetAssessment[], requestedTarget: string | null, noTargetMessage: string
): CampaignSituationFrontAssessment {
  if (!targets.length) return { canLaunch: false, pressureLabel: noTargetMessage, targetRequired: false, target: null, targets };
  const target = requestedTarget ? targets.find((option) => option.targetHexKey === requestedTarget) : undefined;
  const selected = target ?? (targets.length === 1 ? targets[0] : null);
  if (!selected) return {
    canLaunch: false, pressureLabel: `${targets.length} legal opposing targets · choose the engagement hex before queuing.`,
    targetRequired: true, target: null, targets
  };
  const { contactCount, resistanceBand, confidenceBand } = selected;
  const pressureLabel = contactCount === 0 ? "Enemy strength is unknown on the current opposing edge."
    : resistanceBand === "unknown"
      ? `${contactCount} assessed contact area${contactCount === 1 ? "" : "s"} · strength and formation count unknown · ${confidenceBand} confidence.`
      : `${contactCount} assessed opposing contact${contactCount === 1 ? "" : "s"} · ${resistanceBand} resistance · ${confidenceBand} confidence.`;
  return { canLaunch: true, pressureLabel, targetRequired: false, target: selected, targets };
}

/** Returns the selected attack approach, ready for the campaign map's offset grid. */
export function getCampaignEngagementRoute(assessment: CampaignSituationFrontAssessment | null): CampaignEngagementRoute | null {
  const target = assessment?.target;
  if (!assessment?.canLaunch || !target?.originHexKey || target.originHexKey === target.targetHexKey) return null;
  return { originHexKey: target.originHexKey, targetHexKey: target.targetHexKey };
}

/** Shows the exact destination and explains the sequence from order to battle. */
export function renderCampaignEngagementPlanner(input: CampaignEngagementPlannerInput): string {
  const { assessment, resolveLocationLabel, mode } = input;
  const target = assessment.target;
  const route = getCampaignEngagementRoute(assessment);
  const targetOptions = assessment.targets.length > 1
    ? `<fieldset class="campaign-front-target-choice"><legend>Choose engagement target</legend>
        <div class="campaign-front-target-choice__options">${assessment.targets.map((candidate): string => {
          const { targetHexKey, approachLabel, missionLabel } = candidate;
          const destination = resolveLocationLabel(targetHexKey);
          return `<button type="button" data-campaign-front-target-choice="${escapeText(targetHexKey)}" aria-label="${escapeText(`${approachLabel}, ${missionLabel}, ${destination}, Grid ${targetHexKey}`)}" aria-pressed="${targetHexKey === target?.targetHexKey}">
            <strong>${escapeText(approachLabel)}</strong><span>${escapeText(missionLabel)}</span>
            <span class="campaign-front-target-choice__destination">To ${escapeText(destination)}</span><small>Grid ${escapeText(targetHexKey)}</small>
          </button>`;
        }).join("")}</div>
      </fieldset>`
    : "";
  const routeSummary = route && target
    ? `<dl class="campaign-engagement-plan__route">
        <div><dt>From</dt><dd>${escapeText(resolveLocationLabel(route.originHexKey))}<small>Grid ${escapeText(route.originHexKey)}</small></dd></div>
        <div><dt>To</dt><dd>${escapeText(resolveLocationLabel(route.targetHexKey))}<small>Grid ${escapeText(route.targetHexKey)}</small></dd></div>
      </dl>
      <div class="campaign-engagement-plan__mission"><span>${escapeText(target.missionLabel)}</span><button type="button" data-focus-campaign-engagement-route>Show route on map</button></div>`
    : "";
  const unknowns = target?.explicitUnknowns.length
    ? `<details class="campaign-engagement-plan__unknowns"><summary>Intelligence gaps</summary><p>${escapeText(target.explicitUnknowns.join(" · "))}</p></details>`
    : "";
  return `<section class="campaign-front-assessment campaign-engagement-plan" aria-label="Attack plan">
      <strong>${mode === "front" && !target ? "Front assessment" : "Attack plan"}</strong>
      ${routeSummary}
      <p>${escapeText(assessment.pressureLabel)}</p>
      ${targetOptions}
      ${unknowns}
      ${assessment.canLaunch && target ? `<p class="campaign-engagement-plan__steps">Queue the attack for a command decision. If you take tactical command, choose your force mix in the battle briefing and commit it with Begin Battle.</p>` : ""}
    </section>`;
}
