import type { PopupKey } from "../contracts/IPopupManager";

export const SIDEBAR_MINI_TUTORIAL_EVENT = "tutorial:sidebarMiniTutorial";
export const LOGISTICS_PRIORITY_COMMITTED_EVENT = "battle:logisticsPriorityCommitted";

export type SidebarMiniTutorialKey =
  | "baseOperations"
  | "generalProfile"
  | "recon"
  | "airSupport"
  | "logistics"
  | "armyRoster";

export interface SidebarMiniTutorialRequest {
  readonly key: PopupKey;
  readonly force?: boolean;
}

export interface SidebarMiniTutorialStep {
  readonly title: string;
  readonly content: string;
  readonly highlightSelector: string;
  readonly highlightFirstMatch?: boolean;
  readonly position: "top" | "bottom" | "left" | "right" | "center";
  readonly arrowDirection?: "up" | "down" | "left" | "right";
  readonly actionLabel?: string;
  readonly waitForActionSelector?: string;
  readonly actionHint?: string;
}

export interface SidebarMiniTutorialDefinition {
  readonly key: SidebarMiniTutorialKey;
  readonly label: string;
  readonly steps: readonly SidebarMiniTutorialStep[];
}

export const SIDEBAR_MINI_TUTORIALS: readonly SidebarMiniTutorialDefinition[] = [
  {
    key: "baseOperations",
    label: "OPS Brief",
    steps: [
      {
        title: "The Command Post",
        content: "Use this room for the broad view: current orders, battlefield reports, losses, supply, objectives, and current mission conditions.",
        highlightSelector: "#warRoomOverlay [data-war-room-command-strip]",
        position: "bottom",
        arrowDirection: "up",
        actionLabel: "Show Reports"
      },
      {
        title: "Open A Report",
        content: "Select the marked Requisitions folder to review equipment requests.",
        highlightSelector: "#warRoomOverlay [data-hotspot-id='requisitions']",
        highlightFirstMatch: true,
        position: "right",
        arrowDirection: "left",
        waitForActionSelector: "#warRoomOverlay .war-room-hotspot",
        actionHint: "Select the marked Requisitions folder."
      },
      {
        title: "Read The Report",
        content: "The report gives the latest figures and command notes. Close it to inspect another part of the room.",
        highlightSelector: "#warRoomDetail",
        position: "right",
        arrowDirection: "left",
        actionLabel: "Brief Complete"
      }
    ]
  },
  {
    key: "generalProfile",
    label: "General Brief",
    steps: [
      {
        title: "Your Command Record",
        content: "This is your commanding officer's record. It summarizes the strengths brought to every operation.",
        highlightSelector: ".battle-popup[data-popup-key=\"generalProfile\"] .general-profile__identity",
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Bonuses"
      },
      {
        title: "Command Bonuses",
        content: "These figures show the active accuracy, damage, mobility and supply bonuses. Read each bonus before planning your orders.",
        highlightSelector: ".battle-popup[data-popup-key=\"generalProfile\"] #generalProfileStats",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Directives"
      },
      {
        title: "Traits And Directives",
        content: "Traits describe how this commander fights. Directives are the current orders and conditions shaping the operation.",
        highlightSelector: ".battle-popup[data-popup-key=\"generalProfile\"] #generalProfileDirectives",
        position: "left",
        arrowDirection: "right",
        actionLabel: "Brief Complete"
      }
    ]
  },
  {
    key: "recon",
    label: "Recon Brief",
    steps: [
      {
        title: "The Observation Net",
        content: "This board reports only what your reconnaissance units can see now. Old or uncertain contacts are not treated as fact.",
        highlightSelector: ".battle-popup[data-popup-key=\"recon\"] .recon-readiness-board",
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Observers"
      },
      {
        title: "Your Observers",
        content: "Each row names the observing formation and gives its position and viewing range. If no observers report, bring a reconnaissance formation forward.",
        highlightSelector: ".battle-popup[data-popup-key=\"recon\"] :is(.recon-observer-card, .recon-report-empty)",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Contacts"
      },
      {
        title: "Read The Contact",
        content: "Read the contact's position, activity, observation source and estimated strength. If the log is quiet, move an observer to gain sight of new ground.",
        highlightSelector: ".battle-popup[data-popup-key=\"recon\"] .recon-contact-item, .battle-popup[data-popup-key=\"recon\"]:not(:has(.recon-contact-item)) :is(.recon-target-card--quiet, .recon-report-empty)",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        actionLabel: "Brief Complete"
      }
    ]
  },
  {
    key: "airSupport",
    label: "Air Brief",
    steps: [
      {
        title: "Air Readiness",
        content: "Start here. On Deck aircraft can receive orders; In Flight aircraft are committed; Refit aircraft are not yet ready.",
        highlightSelector: ".battle-popup[data-popup-key=\"airSupport\"] .air-readiness-board",
        position: "left",
        arrowDirection: "right",
        actionLabel: "Choose A Mission"
      },
      {
        title: "Choose The Mission",
        content: "Select the kind of sortie you need. The order board changes to show the aircraft, target, and escort choices for that mission.",
        highlightSelector: ".battle-popup[data-popup-key=\"airSupport\"] [data-air-mission-tabs]",
        position: "left",
        arrowDirection: "right",
        waitForActionSelector: ".battle-popup[data-popup-key=\"airSupport\"] [data-air-mission-tab]",
        actionHint: "Select a mission type on the sortie board."
      },
      {
        title: "Prepare The Sortie",
        content: "When a squadron is ready, choose it, mark its target, and add an escort when needed. Review the order before sending it.",
        highlightSelector: ".battle-popup[data-popup-key=\"airSupport\"] [data-air-sortie-board] > :is(.air-sortie-row, .air-target-card--empty)",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Operations Log"
      },
      {
        title: "Track Every Sortie",
        content: "Queued missions can still be cancelled. Once aircraft launch, follow their progress here until they return for refit.",
        highlightSelector: ".battle-popup[data-popup-key=\"airSupport\"] .air-section",
        position: "left",
        arrowDirection: "right",
        actionLabel: "Brief Complete"
      }
    ]
  },
  {
    key: "logistics",
    label: "Logistics Brief",
    steps: [
      {
        title: "Supply Situation",
        content: "Begin with the status report. It warns when ammunition, fuel, convoy coverage, or the supply queue needs attention.",
        highlightSelector: ".battle-popup[data-popup-key=\"logistics\"] [data-logistics-overview]",
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Stocks"
      },
      {
        title: "Where The Supply Is",
        content: "Compare ammo on formations, on convoys, and at base camp. The fuel card uses the same breakdown.",
        highlightSelector: "[data-logistics-supply-categories] [data-logistics-resource='ammo'], [data-logistics-supply-categories]:not(:has([data-logistics-resource='ammo']))",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Priorities"
      },
      {
        title: "Set Supply Priority",
        content: "Set the first formation to Critical. Convoys serve critical formations before lower priorities.",
        highlightSelector: ".battle-popup[data-popup-key=\"logistics\"] .logistics-priority-card [data-logistics-priority=\"critical\"]",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        waitForActionSelector: ".battle-popup[data-popup-key=\"logistics\"] .logistics-priority-card [data-logistics-priority=\"critical\"]",
        actionHint: "Set the highlighted formation to Critical priority."
      },
      {
        title: "Follow The Convoys",
        content: "Track each convoy's cargo, route, status and arrival time here. No active convoys means there are none to track. Keep supply routes open.",
        highlightSelector: ".battle-popup[data-popup-key=\"logistics\"] [data-logistics-convoys] > :is(.logistics-convoy-item, .logistics-panel__empty)",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        actionLabel: "Brief Complete"
      }
    ]
  },
  {
    key: "armyRoster",
    label: "Roster Brief",
    steps: [
      {
        title: "Order Of Battle",
        content: "The summary counts formations at the front, in reserve, and serving in support. Use it for a quick strength check.",
        highlightSelector: ".battle-popup[data-popup-key=\"armyRoster\"] .army-roster-summary",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Frontline"
      },
      {
        title: "Frontline Readiness",
        content: "Frontline entries show strength, experience, ammunition and fuel. Read personnel, equipment and suppression details when shown before assigning orders.",
        highlightSelector: "[data-roster-list='frontline'] [data-combat-formation], [data-roster-list='frontline']:not(:has([data-combat-formation])) :is(.army-roster-entry, .army-roster-empty)",
        highlightFirstMatch: true,
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Reserves"
      },
      {
        title: "Reserves And Support",
        content: "Reserves are available for later commitment. Support formations remain off the firing line while carrying out their assigned work.",
        highlightSelector: ".battle-popup[data-popup-key=\"armyRoster\"] [data-roster-section=\"reserves\"] > header",
        position: "left",
        arrowDirection: "right",
        actionLabel: "Show Requisitions"
      },
      {
        title: "Request Reinforcements",
        content: "Open Battle Requisitions. Compare the cost and arrival time on each card. Track placed orders under Pending arrivals.",
        highlightSelector: ".battle-popup[data-popup-key=\"armyRoster\"] [data-open-battle-requisitions]",
        position: "left",
        arrowDirection: "right",
        waitForActionSelector: ".battle-popup[data-popup-key=\"armyRoster\"] [data-open-battle-requisitions]",
        actionHint: "Open Battle Requisitions."
      }
    ]
  }
];

const MINI_TUTORIAL_BY_KEY = new Map<SidebarMiniTutorialKey, SidebarMiniTutorialDefinition>(
  SIDEBAR_MINI_TUTORIALS.map((tutorial) => [tutorial.key, tutorial])
);

export function normalizeSidebarMiniTutorialKey(key: PopupKey): SidebarMiniTutorialKey | null {
  const normalized = key === "supplies" ? "logistics" : key;
  switch (normalized) {
    case "baseOperations":
    case "generalProfile":
    case "recon":
    case "airSupport":
    case "logistics":
    case "armyRoster":
      return normalized;
    default:
      return null;
  }
}

export function getSidebarMiniTutorial(key: PopupKey): SidebarMiniTutorialDefinition | null {
  const normalized = normalizeSidebarMiniTutorialKey(key);
  return normalized ? MINI_TUTORIAL_BY_KEY.get(normalized) ?? null : null;
}
