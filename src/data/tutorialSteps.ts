/**
 * Tutorial step definitions for the training mission walkthrough.
 * Each step provides structured guidance for the training operation.
 */

import type { TutorialPhase, TutorialStep } from "../state/TutorialState";

export type { TutorialStep };

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    phase: "budget_overview",
    title: "Welcome To Training",
    content:
      "Requisition points (RP) pay for formations and supplies. A Supply Convoy is already assigned. Use the remaining budget to build your force.",
    highlightSelector: "#precombatBudgetPanel",
    position: "left",
    arrowDirection: "right",
    actionLabel: "Continue"
  },
  {
    phase: "unit_categories",
    title: "Choose Your Force",
    content:
      "Infantry holds ground, armor delivers firepower, and support keeps them fighting. Continue to requisition your first battalions.",
    highlightSelector: "#allocationUnitList, #allocationSupportList, #allocationLogisticsList",
    position: "right",
    arrowDirection: "left",
    allowBack: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_infantry",
    title: "Form The Line",
    content:
      "Use the + on Infantry Battalion to requisition three battalions. They hold ground and anchor the front.",
    highlightSelector: "button[data-key='infantry'][data-action='increment']",
    position: "right",
    arrowDirection: "left",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_tanks",
    title: "Attach Armor",
    content:
      "Use the marked + to requisition one Medium Tank Company, one Heavy Tank Company, and one Tank Destroyer Company.",
    highlightSelector: ":is([data-key='tank'], [data-key='heavyTankCompany'], [data-key='tankDestroyerCompany'])[data-quantity='0'] button[data-action='increment']",
    position: "right",
    arrowDirection: "left",
    highlightFirstMatch: true,
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_engineers",
    title: "Bring Engineers",
    content:
      "Add one Engineering Corps. Engineers dig in, breach obstacles, and fortify key hexes.",
    highlightSelector: "button[data-key='engineer'][data-action='increment']",
    position: "right",
    arrowDirection: "left",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_flak",
    title: "Cover The Rear",
    content:
      "Add one Flak Battery. Keep base camp and supply routes under air cover.",
    highlightSelector: "button[data-key='flakBattery'][data-action='increment']",
    position: "right",
    arrowDirection: "left",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_recon",
    title: "Send Recon",
    content:
      "Add one Recon Bike Patrol. It moves quickly and spots enemy positions, but carries little armor or firepower.",
    highlightSelector: "button[data-key='reconBike'][data-action='increment']",
    position: "right",
    arrowDirection: "left",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_howitzer",
    title: "Add Artillery",
    content:
      "Add one Howitzer Battery. It deploys on the map and fires as part of your field force.",
    highlightSelector: "button[data-key='howitzer'][data-action='increment']",
    position: "right",
    arrowDirection: "left",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_ammo",
    title: "Stock Shells",
    content:
      "Add one Ammunition Dump. Without ammo, your guns fall silent.",
    highlightSelector: "button[data-key='ammo'][data-action='increment']",
    position: "left",
    arrowDirection: "right",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_fuel",
    title: "Recovery Teams",
    content:
      "Use the marked + to add a Medical Detachment and a Recovery & Repair Section. They treat casualties and recover damaged vehicles.",
    highlightSelector: ":is([data-key='medic'], [data-key='maintenance'])[data-quantity='0'] button[data-action='increment']",
    position: "left",
    arrowDirection: "right",
    highlightFirstMatch: true,
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "review_allocation",
    title: "Begin Deployment",
    content:
      "Click Begin Battle to lock this force and open the deployment map.",
    highlightSelector: "#proceedToBattle",
    position: "center",
    waitForAction: true,
    actionLabel: "Begin Battle"
  },
  {
    phase: "ui_overview",
    title: "Command Boards",
    content:
      "These sidebar buttons open your command boards. Each board gives a short first-time brief.",
    highlightSelector: ".control-sidebar",
    position: "right",
    arrowDirection: "left",
    actionLabel: "Continue"
  },
  {
    phase: "mission_briefing",
    title: "Operation Rail",
    content:
      "The top rail shows the operation, turn count, current objective, and the initiative group awaiting orders.",
    highlightSelector: ".battle-map-header",
    position: "bottom",
    arrowDirection: "up",
    actionLabel: "Continue"
  },
  {
    phase: "deployment_panel_intro",
    title: "Deployment Board",
    content:
      "Use this board to set base camp and deploy your opening force.",
    highlightSelector: "#deploymentPanel",
    position: "left",
    arrowDirection: "right",
    actionLabel: "Continue"
  },
  {
    phase: "deployment_intro",
    title: "Deployment Plan",
    content:
      "Set base camp first. Deploy Evenly spreads units across open hexes. Deploy Grouped keeps them closer together.",
    highlightSelector: "#assignBaseCamp, #autoDeployEvenly, #autoDeployGrouped",
    position: "left",
    arrowDirection: "right",
    actionLabel: "Continue"
  },
  {
    phase: "base_camp",
    title: "Establish Base Camp",
    content:
      "Choose a marked land hex in Zone Alpha, then click Assign Base Camp. Your convoys draw supplies from camp.",
    highlightSelector: "body:not(:has(#assignBaseCamp:enabled)) #battleMapCanvas .hex-cell.deployment-zone, #assignBaseCamp:enabled",
    highlightFirstMatch: true,
    position: "right",
    arrowDirection: "left",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "place_units",
    title: "Place The Line",
    content:
      "Click Deploy Evenly to spread the force across Zone Alpha, or Deploy Grouped to keep it together. For individual placement, select a reserve and choose an open hex.",
    highlightSelector: "#autoDeployEvenly, #autoDeployGrouped",
    position: "top",
    arrowDirection: "down",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "begin_battle",
    title: "Begin Battle",
    content:
      "Enemy movement is reported to the northeast. Click Begin Mission when deployment is complete.",
    highlightSelector: "#beginBattle",
    position: "bottom",
    arrowDirection: "up",
    waitForAction: true,
    actionLabel: "Engage Enemy"
  },
  {
    phase: "initiative_order",
    title: "Initiative Order",
    content:
      "Initiative decides who acts next. Higher groups move first. When the rail shows Your group, only the highlighted friendly formations can receive orders.",
    highlightSelector: ".enhanced-initiative-turn-controls [data-initiative-status], .initiative-turn-controls-container [data-initiative-status], [data-initiative-status]",
    position: "bottom",
    arrowDirection: "up",
    indicatorLabel: "Battle Brief",
    actionLabel: "Continue"
  },
  {
    phase: "active_group_units",
    title: "Choose A Formation",
    content:
      "Click the highlighted Recon Bike Patrol. It is ready to scout with the current group.",
    highlightSelector: "#battleMapCanvas [data-tutorial-guided-hex='true']",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Recon Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "movement_intro",
    title: "Scout Ahead",
    content:
      "Recon moves quickly and is lightly armed. Click the spotlighted green hex to scout ahead. Other green outlines are legal moves. To inspect the map, right-drag or swipe to pan and scroll or pinch to zoom.",
    highlightSelector: "#battleMapCanvas [data-tutorial-guided-hex='true']",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Recon Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "enemy_activation",
    title: "After The Move",
    content:
      "Your patrol has moved. Watch for enemy movement and check the initiative rail for the next ready formation.",
    highlightSelector: ".enhanced-initiative-turn-controls [data-initiative-status], .initiative-turn-controls-container [data-initiative-status], [data-initiative-status], .battle-activity-log",
    highlightFirstMatch: true,
    position: "bottom",
    arrowDirection: "up",
    indicatorLabel: "Recon Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "engineer_intro",
    title: "Select The Engineers",
    content:
      "The engineers are ready. Click the highlighted Engineering Corps to build fortifications.",
    highlightSelector: "#battleMapCanvas [data-tutorial-guided-hex='true']",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Engineer Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "intel_overlay_expand",
    title: "Open The Order Card",
    content:
      "The compact card shows readiness at a glance. Click Expand to open the engineer's full order card.",
    highlightSelector: "#battleIntelOverlayToggle",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Engineer Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "engineer_orders",
    title: "Build Fortifications",
    content:
      "Click Fortify. Then choose the marked edge facing the nearest enemy. Fortifications protect this position from fire across that edge.",
    highlightSelector: "body:not(:has(#battleFortificationFacing:not(.hidden))) #battleIntelOverlay [data-selection-action='fortifications'], #battleFortificationFacing:not(.hidden) [data-fortification-recommended='true']",
    highlightFirstMatch: true,
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Engineer Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "enemy_response",
    title: "Enemy Response",
    content:
      "Your engineers have built the fortification. Watch the enemy response and check the initiative rail for your next group.",
    highlightSelector: ".enhanced-initiative-turn-controls [data-initiative-status], .initiative-turn-controls-container [data-initiative-status], [data-initiative-status], .battle-activity-log",
    highlightFirstMatch: true,
    position: "bottom",
    arrowDirection: "up",
    indicatorLabel: "Enemy Movement",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "artillery_support_intro",
    title: "Artillery Support",
    content:
      "Corps Artillery is ready off-map. A friendly observer with sight of the target can direct its fire.",
    highlightSelector: "#battleMapCanvas",
    showSpotlight: false,
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Artillery Drill",
    waitForAction: false,
    actionLabel: "Continue"
  },
  {
    phase: "select_artillery_observer",
    title: "Choose Observer",
    content:
      "Click the highlighted friendly formation. It has eyes on a target and can direct Corps Artillery.",
    highlightSelector: "#battleMapCanvas [data-tutorial-guided-hex='true']",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Artillery Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "artillery_intro",
    title: "Call Artillery",
    content:
      "Click Call Corps Artillery Group and choose a marked enemy hex. The order card shows when shells arrive. A crosshair marks the target.",
    highlightSelector: "#battleIntelOverlay [data-selection-action='callArtillery']",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Artillery Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "post_artillery_enemy_response",
    title: "Strike Scheduled",
    content:
      "Corps Artillery has a target. Check the initiative rail to see which group is ready while the strike is pending.",
    highlightSelector: ".enhanced-initiative-turn-controls [data-initiative-status], .initiative-turn-controls-container [data-initiative-status], [data-initiative-status], .battle-activity-log",
    highlightFirstMatch: true,
    position: "bottom",
    arrowDirection: "up",
    indicatorLabel: "Artillery Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_attack_unit",
    title: "Select A Firing Unit",
    content:
      "Click the highlighted friendly formation. It has a target in range and can fire now.",
    highlightSelector: "#battleMapCanvas [data-tutorial-guided-hex='true']",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Fire Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "attack_intro",
    title: "Fire Orders",
    content:
      "Choose a red-outlined enemy hex. Review the projected damage and return fire, then click Attack to commit the order.",
    highlightSelector: "#battleMapCanvas .hex-cell.attack-target-highlight, #battleMapCanvas .hex-tile.attack-target-highlight",
    showSpotlight: false,
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Fire Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "spend_activation",
    title: "Advance Initiative",
    content:
      "Check the Activity Log for the result. When Next Group is available, click it to pass initiative.",
    highlightSelector: ".enhanced-initiative-turn-controls .group-advance-btn",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Initiative",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "round_handoff",
    title: "Initiative Advances",
    content:
      "Watch the field as initiative passes. The rail will show when a friendly formation is ready to lay smoke.",
    highlightSelector: ".enhanced-initiative-turn-controls [data-initiative-status], .battle-activity-log",
    highlightFirstMatch: true,
    position: "bottom",
    arrowDirection: "up",
    indicatorLabel: "Initiative",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "select_smoke_unit",
    title: "Choose A Smoke Unit",
    content:
      "Click the highlighted friendly formation. It can lay a smoke screen to block enemy sight across a hex edge.",
    highlightSelector: "#battleMapCanvas [data-tutorial-guided-hex='true']",
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Smoke Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "smoke_demo",
    title: "Lay Smoke",
    content:
      "Click Lay Smoke. Choose your own hex or a neighboring hex, then choose the edge to screen.",
    highlightSelector: "#battleIntelOverlay [data-selection-action='laySmoke'], #battleFortificationFacingPreview .fortification-facing-preview-svg",
    highlightFirstMatch: true,
    position: "right",
    arrowDirection: "left",
    indicatorLabel: "Smoke Drill",
    waitForAction: true,
    actionLabel: "Continue"
  },
  {
    phase: "complete",
    title: "Ready For Battle",
    content:
      "The smoke screen is in place. Check the objective and initiative rail, then choose a ready formation and issue its next order. Good luck, General{generalName}.",
    position: "center",
    indicatorLabel: "Training Complete",
    actionLabel: "Dismiss"
  }
];

const PHASE_INDEX_MAP = new Map<TutorialPhase, number>(
  TUTORIAL_STEPS.map((step, index) => [step.phase, index])
);

export function getTutorialStep(phase: TutorialPhase): TutorialStep | null {
  const index = PHASE_INDEX_MAP.get(phase);
  if (index === undefined) return null;
  return TUTORIAL_STEPS[index];
}

export function getTutorialStepNumber(phase: TutorialPhase): number | null {
  const index = PHASE_INDEX_MAP.get(phase);
  return index === undefined ? null : index + 1;
}

export function getNextPhase(currentPhase: TutorialPhase): TutorialPhase | null {
  const currentIndex = PHASE_INDEX_MAP.get(currentPhase);
  if (currentIndex === undefined) return null;
  if (currentPhase === "complete") return null;

  const nextIndex = currentIndex + 1;
  if (nextIndex >= TUTORIAL_STEPS.length) return "complete";

  return TUTORIAL_STEPS[nextIndex].phase;
}

export function getPreviousPhase(currentPhase: TutorialPhase): TutorialPhase | null {
  const currentIndex = PHASE_INDEX_MAP.get(currentPhase);
  if (currentIndex === undefined || currentIndex <= 0) return null;

  return TUTORIAL_STEPS[currentIndex - 1].phase;
}

export function isFirstPhase(phase: TutorialPhase): boolean {
  return phase === "budget_overview";
}

export function getPrecombatPhases(): TutorialPhase[] {
  return [
    "budget_overview",
    "unit_categories",
    "select_infantry",
    "select_tanks",
    "select_engineers",
    "select_flak",
    "select_recon",
    "select_howitzer",
    "select_ammo",
    "select_fuel",
    "review_allocation"
  ];
}

export function getDeploymentPhases(): TutorialPhase[] {
  return [
    "ui_overview",
    "mission_briefing",
    "deployment_panel_intro",
    "deployment_intro",
    "base_camp",
    "place_units",
    "begin_battle"
  ];
}

export function getCombatPhases(): TutorialPhase[] {
  return [
    "initiative_order",
    "active_group_units",
    "movement_intro",
    "enemy_activation",
    "engineer_intro",
    "intel_overlay_expand",
    "engineer_orders",
    "enemy_response",
    "artillery_support_intro",
    "select_artillery_observer",
    "artillery_intro",
    "post_artillery_enemy_response",
    "select_attack_unit",
    "attack_intro",
    "spend_activation",
    "round_handoff",
    "select_smoke_unit",
    "smoke_demo",
    "complete"
  ];
}
