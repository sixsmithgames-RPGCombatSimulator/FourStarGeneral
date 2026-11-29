import type { CampaignEngagementRoute } from "../../rendering/CampaignEngagementRoute";
import type { CampaignEngagementContext, CampaignMissionType } from "../../core/campaignTypes";
import { MISSION_TYPE_LABELS } from "../../game/campaign/EngagementContextBuilder";

const MISSION_HELP: Readonly<Record<CampaignMissionType, string>> = {
  lineAssault: "Attack a lightly fortified line. Enemy defenders start dug in at level 2 when defenses are intact.",
  meetingEngagement: "Fight for contested ground. Enemy defenders start without entrenchment.",
  fortifiedAssault: "Attack a heavily fortified position. Enemy defenders start dug in at level 3 when defenses are intact.",
  portAssault: "Attack a port. Enemy defenders can start dug in at level 1.",
  airfieldRaid: "Attack an airfield. Enemy defenders can start dug in at level 1.",
  depotRaid: "Attack a supply depot. Enemy defenders can start dug in at level 1."
};

/** One legal front approach and the intelligence available to the commander for it. */
export interface CampaignSituationFrontTargetAssessment {
  /** Canonical map offset of the friendly side of the selected approach. */
  readonly originHexKey?: string;
  readonly targetHexKey: string;
  readonly approachLabel: string;
  readonly missionType: CampaignMissionType;
  readonly missionLabel: string;
  readonly roleLabel: string;
  readonly contactCount: number;
  readonly resistanceBand: string;
  readonly confidenceBand: string;
  readonly explicitUnknowns: readonly string[];
}

/** Target choices and the intelligence for the currently selected attack. */
export interface CampaignSituationFrontAssessment {
  readonly canLaunch: boolean;
  readonly pressureLabel: string;
  readonly targetRequired: boolean;
  readonly target: CampaignSituationFrontTargetAssessment | null;
  readonly targets: readonly CampaignSituationFrontTargetAssessment[];
}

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

function renderMissionHelp(target: CampaignSituationFrontTargetAssessment): string {
  const id = escapeText(`campaign-mission-help-${target.targetHexKey}`);
  const label = escapeText(`About ${target.missionLabel} at ${target.approachLabel}, Grid ${target.targetHexKey}`);
  return `<span class="campaign-mission-help">
    <button type="button" class="campaign-mission-help__button" popovertarget="${id}" aria-label="${label}" aria-describedby="${id}"><span aria-hidden="true">i</span></button>
    <span class="campaign-mission-help__tip" id="${id}" popover="auto" role="tooltip">${escapeText(MISSION_HELP[target.missionType])}</span>
  </span>`;
}

function placeMissionHelp(button: Element, tip: HTMLElement): void {
  const anchor = button.getBoundingClientRect();
  const { width, height } = tip.getBoundingClientRect();
  const edge = 8;
  // Keep the tip next to its icon and above the inspector's scrolling and sticky controls.
  const top = anchor.bottom + height <= window.innerHeight - edge ? anchor.bottom : Math.max(edge, anchor.top - height);
  const left = Math.max(edge, Math.min(anchor.right - width, window.innerWidth - width - edge));
  tip.style.top = `${top}px`;
  tip.style.left = `${left}px`;
}

/** Adds hover and keyboard-focus help to the inspector's touch-toggleable mission info buttons. */
export function bindCampaignMissionHelp(root: HTMLElement, shell: Element | null): void {
  const groupSelector = ".campaign-mission-help";
  let activeTip: HTMLElement | null = null;
  const findButton = (target: EventTarget | null): HTMLButtonElement | null =>
    target instanceof Element ? target.closest<HTMLButtonElement>(".campaign-mission-help__button") : null;
  const findOpenTip = (): HTMLElement | null =>
    activeTip?.isConnected && activeTip.matches(":popover-open") ? activeTip : null;
  const openTip = (button: HTMLButtonElement, tip: HTMLElement): void => {
    if (tip.matches(":popover-open")) return;
    tip.removeAttribute("data-pinned");
    tip.showPopover();
    activeTip = tip;
    placeMissionHelp(button, tip);
  };

  root.addEventListener("pointerover", (event) => {
    const button = findButton(event.target);
    const tip = button?.nextElementSibling;
    if (event.pointerType !== "touch" && button && tip instanceof HTMLElement) openTip(button, tip);
  });
  root.addEventListener("focusin", (event) => {
    const button = findButton(event.target);
    const tip = button?.nextElementSibling;
    if (button?.matches(":focus-visible") && tip instanceof HTMLElement) openTip(button, tip);
  });
  root.addEventListener("click", (event) => {
    const button = findButton(event.target);
    const tip = button?.nextElementSibling;
    if (!button || !(tip instanceof HTMLElement)) return;
    event.preventDefault();
    if (tip.matches(":popover-open") && tip.hasAttribute("data-pinned")) {
      tip.hidePopover();
      return;
    }
    openTip(button, tip);
    tip.setAttribute("data-pinned", "");
  });
  root.addEventListener("pointerout", (event) => {
    const tip = findOpenTip();
    const group = tip?.parentElement;
    if (!tip || !group || tip.hasAttribute("data-pinned") || group.querySelector(":focus-visible")) return;
    if (event.target instanceof Element && event.target.closest(groupSelector) === group
      && !(event.relatedTarget instanceof Node && group.contains(event.relatedTarget))) tip.hidePopover();
  });
  root.addEventListener("focusout", (event) => {
    const button = findButton(event.target);
    const tip = button?.nextElementSibling;
    if (tip instanceof HTMLElement && tip.matches(":popover-open") && !tip.hasAttribute("data-pinned")
      && !tip.parentElement?.matches(":hover")) tip.hidePopover();
  });

  const scrollOwner = root.querySelector(".campaign-context-inspector__body");
  scrollOwner?.addEventListener("scroll", () => {
    const tip = findOpenTip();
    const anchor = tip?.previousElementSibling;
    if (!tip || !anchor) return;
    const visible = scrollOwner.getBoundingClientRect();
    const bounds = anchor.getBoundingClientRect();
    if (bounds.bottom <= visible.top || bounds.top >= visible.bottom) tip.hidePopover();
    else placeMissionHelp(anchor, tip);
  });
  shell?.addEventListener("keydown", (event) => {
    if (!(event instanceof KeyboardEvent) || event.key !== "Escape") return;
    const tip = findOpenTip();
    if (!tip) return;
    tip.hidePopover();
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
}

/** Projects only the public geography and the player's assessed intelligence from a tactical context. */
export function projectCampaignAttackTarget(
  context: CampaignEngagementContext, originHexKey: string | undefined, approachLabel: string
): CampaignSituationFrontTargetAssessment {
  const briefing = context.intelligenceBriefing;
  return {
    targetHexKey: context.battleHexKey, originHexKey, approachLabel,
    missionType: context.missionType, missionLabel: MISSION_TYPE_LABELS[context.missionType], roleLabel: "Allied attack · German defense",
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
    canLaunch: false, pressureLabel: `${targets.length} targets in reach. Choose where to attack.`,
    targetRequired: true, target: null, targets
  };
  const { contactCount, resistanceBand, confidenceBand } = selected;
  const pressureLabel = contactCount === 0 ? "Enemy strength at this target is unknown."
    : `${contactCount} reported enemy position${contactCount === 1 ? "" : "s"} · ${resistanceBand === "unknown"
      ? "enemy strength and numbers unknown" : `${resistanceBand} resistance`} · ${confidenceBand === "none"
      ? "no confidence rating" : `${confidenceBand} confidence`}.`;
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
    ? `<fieldset class="campaign-front-target-choice"><legend>Choose attack target</legend>
        <div class="campaign-front-target-choice__options">${assessment.targets.map((candidate): string => {
          const { targetHexKey, approachLabel, missionLabel } = candidate;
          const destination = resolveLocationLabel(targetHexKey);
          return `<div class="campaign-front-target-choice__option">
            <button type="button" data-campaign-front-target-choice="${escapeText(targetHexKey)}" aria-label="${escapeText(`${approachLabel}, ${missionLabel}, ${destination}, Grid ${targetHexKey}`)}" aria-pressed="${targetHexKey === target?.targetHexKey}">
              <strong>${escapeText(approachLabel)}</strong><span>${escapeText(missionLabel)}</span>
              <span class="campaign-front-target-choice__destination">To ${escapeText(destination)}</span><small>Grid ${escapeText(targetHexKey)}</small>
            </button>
            ${renderMissionHelp(candidate)}
          </div>`;
        }).join("")}</div>
      </fieldset>`
    : "";
  const routeSummary = route && target
    ? `<dl class="campaign-engagement-plan__route">
        <div><dt>From</dt><dd>${escapeText(resolveLocationLabel(route.originHexKey))}<small>Grid ${escapeText(route.originHexKey)}</small></dd></div>
        <div><dt>To</dt><dd>${escapeText(resolveLocationLabel(route.targetHexKey))}<small>Grid ${escapeText(route.targetHexKey)}</small></dd></div>
      </dl>
      <div class="campaign-engagement-plan__mission">
        <span class="campaign-engagement-plan__mission-type">${escapeText(target.missionLabel)}${targetOptions ? "" : renderMissionHelp(target)}</span>
        <button type="button" data-focus-campaign-engagement-route>Show route on map</button>
      </div>`
    : "";
  const unknowns = target?.explicitUnknowns.length
    ? `<details class="campaign-engagement-plan__unknowns"><summary>What we don’t know</summary><p>${escapeText(target.explicitUnknowns.join(" · "))}</p></details>`
    : "";
  return `<section class="campaign-front-assessment campaign-engagement-plan" aria-label="Attack plan">
      <strong>${mode === "front" && !target ? "Front assessment" : "Attack plan"}</strong>
      ${routeSummary}
      <p>${escapeText(assessment.pressureLabel)}</p>
      ${targetOptions}
      ${unknowns}
      ${assessment.canLaunch && target ? `<p class="campaign-engagement-plan__steps">Queue attack adds this plan to Engagements. If you lead the battle, you’ll choose which formations to send in the battle briefing.</p>` : ""}
    </section>`;
}
