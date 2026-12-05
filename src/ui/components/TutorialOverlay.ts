/**
 * TutorialOverlay renders professional-grade tutorial popups with highlights,
 * arrows, and step-by-step progression for the training mission.
 */

import {
  ensureTutorialState,
  type TutorialPhase,
  type TutorialProgress
} from "../../state/TutorialState";
import { getTutorialStep, getNextPhase, getPrecombatPhases, getPreviousPhase, getTutorialStepNumber, type TutorialStep } from "../../data/tutorialSteps";
import {
  getSidebarMiniTutorial,
  LOGISTICS_PRIORITY_COMMITTED_EVENT,
  SIDEBAR_MINI_TUTORIAL_EVENT,
  type SidebarMiniTutorialDefinition,
  type SidebarMiniTutorialKey,
  type SidebarMiniTutorialRequest,
  type SidebarMiniTutorialStep
} from "../../data/sidebarMiniTutorials";
import { ensureRosterInitialized, findGeneralById } from "../../utils/rosterStorage";

const REQUISITION_PHASES = new Set(getPrecombatPhases());

const TOP_DOCKED_BATTLE_PHASES = new Set<TutorialPhase>([
  "initiative_order",
  "initiative_group",
  "active_group_units",
  "movement_intro",
  "attack_intro",
  "select_smoke_unit",
  "intel_overlay_expand",
  "smoke_demo",
  "spend_activation",
  "enemy_activation",
  "enemy_response",
  "post_artillery_enemy_response",
  "next_unit",
  "skip_group",
  "engineer_intro",
  "engineer_orders",
  "select_attack_unit",
  "artillery_support_intro",
  "artillery_intro",
  "select_artillery_observer",
  "flak_intro",
  "round_handoff",
  "turn_end",
  "mission_objectives",
  "complete"
]);

/**
 * Creates and manages the tutorial overlay UI.
 */
export class TutorialOverlay {
  private container: HTMLElement | null = null;
  private backdropElement: HTMLElement | null = null;
  private panelElement: HTMLElement | null = null;
  private spotlightElement: HTMLElement | null = null;
  private unsubscribe: (() => void) | null = null;
  private currentStep: TutorialStep | null = null;
  private lastRenderedPhase: TutorialPhase | null = null;
  private focusBeforeOpening: HTMLElement | null = null;
  private syncingCanProceed = false;
  private onViewportChange: ((event: Event) => void) | null = null;
  private domObserver: MutationObserver | null = null;
  private domObserverScheduled = false;
  private domObserverRafId: number | null = null;
  private anchorAttemptId = 0;
  private anchorTimeoutId: number | null = null;
  private lastResolvedAnchorSelector: string | null = null;
  private lastAnchoredSelector: string | null = null;
  private lastAnchoredTarget: HTMLElement | null = null;
  private activeMiniTutorial: SidebarMiniTutorialDefinition | null = null;
  private activeMiniTutorialStepIndex = 0;
  private sidebarMiniTutorialListener: ((event: Event) => void) | null = null;
  private sidebarMiniTutorialInteractionListener: ((event: Event) => void) | null = null;
  private readonly sidebarMiniTutorialStorageKey = "four-star-general.sidebar-mini-tutorials.v1";

  private getHighlightTargets(selector: string): HTMLElement[] {
    const visibleTargets = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    return this.currentStep?.highlightFirstMatch === true ? visibleTargets.slice(0, 1) : visibleTargets;
  }

  private getPrimaryHighlightTarget(selector: string): HTMLElement | null {
    return this.getHighlightTargets(selector)[0] ?? document.querySelector<HTMLElement>(selector);
  }

  private getHighlightBounds(
    selector: string
  ): { left: number; top: number; right: number; bottom: number; width: number; height: number } | null {
    const targets = this.getHighlightTargets(selector);
    if (targets.length === 0) {
      return null;
    }

    const bounds = targets.reduce(
      (accumulator, element) => {
        const rect = element.getBoundingClientRect();
        return {
          left: Math.min(accumulator.left, rect.left),
          top: Math.min(accumulator.top, rect.top),
          right: Math.max(accumulator.right, rect.right),
          bottom: Math.max(accumulator.bottom, rect.bottom)
        };
      },
      {
        left: Number.POSITIVE_INFINITY,
        top: Number.POSITIVE_INFINITY,
        right: Number.NEGATIVE_INFINITY,
        bottom: Number.NEGATIVE_INFINITY
      }
    );

    return {
      ...bounds,
      width: Math.max(0, bounds.right - bounds.left),
      height: Math.max(0, bounds.bottom - bounds.top)
    };
  }

  /**
   * Initializes the tutorial overlay and subscribes to state changes.
   */
  initialize(): void {
    this.createOverlayElements();
    this.bindEvents();

    const tutorialState = ensureTutorialState();
    this.unsubscribe = tutorialState.subscribe((progress) => {
      this.handleProgressUpdate(progress);
    });

    // Initial render if tutorial is already active
    const progress = tutorialState.getProgress();
    if (progress.isActive) {
      this.handleProgressUpdate(progress);
    }

    if (!this.sidebarMiniTutorialListener) {
      this.sidebarMiniTutorialListener = (event: Event) => {
        this.handleSidebarMiniTutorialRequest(event as CustomEvent<SidebarMiniTutorialRequest>);
      };
      document.addEventListener(SIDEBAR_MINI_TUTORIAL_EVENT, this.sidebarMiniTutorialListener);
    }
    if (!this.sidebarMiniTutorialInteractionListener) {
      this.sidebarMiniTutorialInteractionListener = (event: Event) => {
        this.handleSidebarMiniTutorialInteraction(event);
      };
      // Capture panel actions before dynamic boards (notably Air Support) rerender
      // and detach the clicked control during their own click handler.
      document.addEventListener("click", this.sidebarMiniTutorialInteractionListener, true);
      document.addEventListener(LOGISTICS_PRIORITY_COMMITTED_EVENT, this.sidebarMiniTutorialInteractionListener);
    }
  }

  /**
   * Cleans up the overlay and unsubscribes from state.
   */
  dispose(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.onViewportChange) {
      window.removeEventListener("resize", this.onViewportChange);
      window.removeEventListener("scroll", this.onViewportChange, true);
      this.onViewportChange = null;
    }
    this.stopDomObserver();
    this.clearAnchorRetry();
    if (this.sidebarMiniTutorialListener) {
      document.removeEventListener(SIDEBAR_MINI_TUTORIAL_EVENT, this.sidebarMiniTutorialListener);
      this.sidebarMiniTutorialListener = null;
    }
    if (this.sidebarMiniTutorialInteractionListener) {
      document.removeEventListener("click", this.sidebarMiniTutorialInteractionListener, true);
      document.removeEventListener(LOGISTICS_PRIORITY_COMMITTED_EVENT, this.sidebarMiniTutorialInteractionListener);
      this.sidebarMiniTutorialInteractionListener = null;
    }
    document.removeEventListener("focusin", this.handleDocumentFocus);
    this.removeOverlayElements();
  }

  /**
   * Creates the overlay DOM elements.
   */
  private createOverlayElements(): void {
    // Container for the entire tutorial overlay system
    this.container = document.createElement("div");
    this.container.id = "tutorialOverlayContainer";
    this.container.className = "tutorial-overlay-container hidden";
    this.container.setAttribute("role", "dialog");
    this.container.setAttribute("aria-label", "Tutorial");
    this.container.setAttribute("aria-describedby", "tutorialStepDescription");

    // Semi-transparent backdrop
    this.backdropElement = document.createElement("div");
    this.backdropElement.className = "tutorial-backdrop";

    // Spotlight cutout for highlighted elements
    this.spotlightElement = document.createElement("div");
    this.spotlightElement.className = "tutorial-spotlight hidden";

    // Main tutorial panel
    this.panelElement = document.createElement("div");
    this.panelElement.className = "tutorial-panel";
    this.panelElement.tabIndex = -1;
    this.panelElement.innerHTML = `
      <div class="tutorial-panel-header">
        <span class="tutorial-step-indicator"></span>
        <div class="tutorial-header-buttons">
          <button type="button" class="tutorial-back-btn" aria-label="Previous step">Back</button>
          <button type="button" class="tutorial-skip-btn" aria-label="Skip tutorial">Skip</button>
        </div>
      </div>
      <div class="tutorial-panel-content">
        <h3 class="tutorial-title"></h3>
        <p class="tutorial-description" id="tutorialStepDescription"></p>
      </div>
      <div class="tutorial-panel-footer">
        <button type="button" class="tutorial-action-btn primary-button">Continue</button>
        <p class="tutorial-action-hint" role="status" hidden></p>
      </div>
      <div class="tutorial-arrow hidden"></div>
    `;

    this.container.appendChild(this.backdropElement);
    this.container.appendChild(this.spotlightElement);
    this.container.appendChild(this.panelElement);

    document.body.appendChild(this.container);
  }

  /**
   * Removes overlay elements from the DOM.
   */
  private removeOverlayElements(): void {
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.backdropElement = null;
    this.panelElement = null;
    this.spotlightElement = null;
  }

  /**
   * Binds event handlers.
   */
  private bindEvents(): void {
    if (!this.panelElement) return;

    const backBtn = this.panelElement.querySelector(".tutorial-back-btn");
    const skipBtn = this.panelElement.querySelector(".tutorial-skip-btn");

    backBtn?.addEventListener("click", () => this.handleBack());
    skipBtn?.addEventListener("click", () => this.handleSkip());

    // The browser already activates each focused button on Enter or Space.
    this.container?.addEventListener("keydown", (event) => this.handleTutorialKeydown(event));
    document.addEventListener("focusin", this.handleDocumentFocus);

    if (!this.onViewportChange) {
      this.onViewportChange = (event) => {
        const step = this.currentStep;
        if (event.type === "resize" && step?.highlightSelector &&
          (this.isMobileRequisitionStep(step) || (this.activeMiniTutorial && step.highlightFirstMatch))) {
          this.scrollTargetIntoView(step.highlightSelector);
        }
        // Keep spotlight/panel aligned as the UI changes (scrolling, resize, popups opening)
        if (this.currentStep?.highlightSelector && this.currentStep.showSpotlight !== false) {
          this.positionSpotlight(this.currentStep.highlightSelector);
        }
        this.positionPanelForCurrentStep();
      };
      window.addEventListener("resize", this.onViewportChange);
      // Capture scroll events from nested scroll containers (sidebars/panels)
      window.addEventListener("scroll", this.onViewportChange, true);
    }
  }

  /** Keeps keyboard input within prompts that block interaction with the field. */
  private handleTutorialKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    if (event.key === "Escape" && this.currentStep?.phase !== "complete") {
      event.preventDefault();
      this.handleSkip();
      return;
    }
    if (event.key !== "Tab" || this.container?.getAttribute("aria-modal") !== "true") return;

    const controls = Array.from(this.container.querySelectorAll<HTMLButtonElement>("button"))
      .filter((button) => !button.disabled && !button.hidden && button.style.display !== "none");
    const index = controls.findIndex((button) => button === document.activeElement);
    const nextIndex = event.shiftKey
      ? (index <= 0 ? controls.length - 1 : index - 1)
      : (index + 1) % controls.length;
    event.preventDefault();
    controls[nextIndex]?.focus({ preventScroll: true });
  }

  /** Reclaims modal focus after the screen transition returns focus to the game. */
  private readonly handleDocumentFocus = (event: FocusEvent): void => {
    if (!this.container || this.container.classList.contains("hidden")
      || this.container.getAttribute("aria-modal") !== "true"
      || !(event.target instanceof HTMLElement) || this.container.contains(event.target)
      || this.isScreenTransitionActive()) return;
    this.focusBeforeOpening ??= event.target;
    this.focusTutorialStep();
  };

  /** Lets the higher screen-transition status own focus until it clears. */
  private isScreenTransitionActive(): boolean {
    return document.querySelector("#screenTransitionStatus:not(.hidden)") !== null;
  }

  /** Focuses Continue on briefing steps or the text when a real game action is required. */
  private focusTutorialStep(): void {
    if (!this.panelElement || this.isScreenTransitionActive()) return;
    const action = this.panelElement.querySelector<HTMLButtonElement>(".tutorial-action-btn:not([hidden]):enabled");
    (action ?? this.panelElement).focus({ preventScroll: true });
  }

  /**
   * Handles tutorial state updates.
   */
  private handleProgressUpdate(progress: TutorialProgress): void {
    if (!progress.isActive || progress.currentPhase === "inactive") {
      this.hide();
      return;
    }

    this.activeMiniTutorial = null;

    const step = getTutorialStep(progress.currentPhase);
    if (!step) {
      this.hide();
      return;
    }
    if (
      !this.syncingCanProceed &&
      step.waitForAction === true &&
      progress.canProceed === true &&
      this.lastRenderedPhase !== progress.currentPhase &&
      !progress.completedPhases.includes(progress.currentPhase)
    ) {
      this.syncingCanProceed = true;
      ensureTutorialState().setCanProceed(false);
      this.syncingCanProceed = false;
      return;
    }

    const phaseChanged = this.lastRenderedPhase !== progress.currentPhase;
    const active = document.activeElement;
    const previousTarget = this.currentStep?.highlightSelector;
    const focusWasPartOfStep = this.container?.contains(active) || (previousTarget && active?.closest(previousTarget));
    this.currentStep = step;
    this.lastRenderedPhase = progress.currentPhase;
    this.show();
    this.renderStep(step);
    if (phaseChanged && (focusWasPartOfStep || step.waitForAction !== true || document.activeElement === document.body)) {
      this.focusTutorialStep();
    }
  }

  private handleSidebarMiniTutorialRequest(event: CustomEvent<SidebarMiniTutorialRequest>): void {
    const request = event.detail;
    const tutorial = request?.key ? getSidebarMiniTutorial(request.key) : null;
    if (!tutorial) {
      return;
    }

    const tutorialState = ensureTutorialState();
    if (tutorialState.isTutorialActive() && request.force !== true) {
      return;
    }

    if (request.force !== true && this.hasSeenSidebarMiniTutorial(tutorial.key)) {
      return;
    }

    this.activeMiniTutorial = tutorial;
    this.activeMiniTutorialStepIndex = 0;

    this.show();
    this.renderSidebarMiniTutorialStep();
    this.focusTutorialStep();
  }

  private renderSidebarMiniTutorialStep(): void {
    const tutorial = this.activeMiniTutorial;
    const miniStep = tutorial?.steps[this.activeMiniTutorialStepIndex];
    if (!this.panelElement || !tutorial || !miniStep) {
      return;
    }

    const waitsForAvailableAction = Boolean(
      miniStep.waitForActionSelector
      && document.querySelector(miniStep.waitForActionSelector)
    );
    this.currentStep = this.createTutorialStepFromMiniStep(miniStep, waitsForAvailableAction);

    if (this.container) {
      this.container.setAttribute("aria-modal", "false");
      this.container.setAttribute("aria-label", tutorial.label);
    }

    if (this.backdropElement) {
      this.backdropElement.style.background = "rgba(0, 0, 0, 0)";
      this.backdropElement.style.pointerEvents = "none";
    }
    if (this.container) {
      this.container.style.pointerEvents = "none";
    }
    if (this.spotlightElement) {
      this.spotlightElement.style.pointerEvents = "none";
    }
    this.panelElement.style.pointerEvents = "auto";

    const stepIndicator = this.panelElement.querySelector(".tutorial-step-indicator");
    if (stepIndicator) {
      stepIndicator.textContent = `${tutorial.label} ${this.activeMiniTutorialStepIndex + 1} of ${tutorial.steps.length}`;
    }

    const backBtn = this.panelElement.querySelector<HTMLButtonElement>(".tutorial-back-btn");
    if (backBtn) {
      backBtn.style.display = "none";
    }

    const skipBtn = this.panelElement.querySelector<HTMLButtonElement>(".tutorial-skip-btn");
    if (skipBtn) {
      skipBtn.style.display = "";
      skipBtn.textContent = "Close";
      skipBtn.setAttribute("aria-label", "Close brief");
    }

    const titleEl = this.panelElement.querySelector(".tutorial-title");
    const descEl = this.panelElement.querySelector(".tutorial-description");
    if (titleEl) titleEl.textContent = miniStep.title;
    if (descEl) descEl.textContent = miniStep.content;

    const actionBtn = this.panelElement.querySelector<HTMLButtonElement>(".tutorial-action-btn");
    if (actionBtn) {
      actionBtn.onclick = () => this.handleAction();
      actionBtn.hidden = waitsForAvailableAction;
      actionBtn.textContent = miniStep.actionLabel ?? "Continue";
      actionBtn.disabled = false;
      actionBtn.classList.remove("waiting");
    }

    const actionHint = this.panelElement.querySelector<HTMLElement>(".tutorial-action-hint");
    if (actionHint) {
      actionHint.hidden = !waitsForAvailableAction;
      actionHint.textContent = waitsForAvailableAction
        ? miniStep.actionHint ?? "Use the highlighted control to continue."
        : "";
    }

    ensureTutorialState().clearHighlight();
    this.ensureAnchorTarget(miniStep.highlightSelector);
    this.positionPanel(this.currentStep);
  }

  private createTutorialStepFromMiniStep(
    step: SidebarMiniTutorialStep,
    waitForAction: boolean
  ): TutorialStep {
    return {
      phase: "inactive",
      title: step.title,
      content: step.content,
      highlightSelector: step.highlightSelector,
      highlightFirstMatch: step.highlightFirstMatch,
      position: step.position,
      arrowDirection: step.arrowDirection,
      actionLabel: step.actionLabel,
      waitForAction
    };
  }

  private handleSidebarMiniTutorialInteraction(event: Event): void {
    const tutorial = this.activeMiniTutorial;
    const stepIndex = this.activeMiniTutorialStepIndex;
    const miniStep = tutorial?.steps[stepIndex];
    const target = event.target;
    if (!tutorial || !(target instanceof Element)) {
      return;
    }

    if (target.closest("#battlePopupClose, #warRoomClose")) {
      this.markSidebarMiniTutorialSeen(tutorial.key);
      this.dismissSidebarMiniTutorial();
      return;
    }

    if (!miniStep?.waitForActionSelector) {
      return;
    }

    const control = target.closest(miniStep.waitForActionSelector);
    if (!control) {
      return;
    }

    if (tutorial.key === "logistics" && (event.type !== LOGISTICS_PRIORITY_COMMITTED_EVENT ||
      !control.hasAttribute("data-tutorial-target"))) return;

    window.setTimeout(() => {
      if (this.activeMiniTutorial === tutorial && this.activeMiniTutorialStepIndex === stepIndex) {
        this.advanceSidebarMiniTutorial();
      }
    }, 0);
  }

  private advanceSidebarMiniTutorial(): void {
    const tutorial = this.activeMiniTutorial;
    if (!tutorial) {
      return;
    }

    if (this.activeMiniTutorialStepIndex < tutorial.steps.length - 1) {
      const focusWasInTutorial = this.container?.contains(document.activeElement);
      this.activeMiniTutorialStepIndex += 1;
      this.renderSidebarMiniTutorialStep();
      if (focusWasInTutorial) this.focusTutorialStep();
      return;
    }

    this.markSidebarMiniTutorialSeen(tutorial.key);
    this.dismissSidebarMiniTutorial();
  }

  /**
   * Renders the current tutorial step.
   */
  private renderStep(step: TutorialStep): void {
    if (!this.panelElement) return;

    this.activeMiniTutorial = null;
    if (this.container) {
      this.container.setAttribute("aria-modal", String(step.waitForAction !== true));
      this.container.setAttribute("aria-label", step.title);
    }
    const tutorialState = ensureTutorialState();

    if (this.backdropElement) {
      this.backdropElement.style.background = step.highlightSelector ? "rgba(0, 0, 0, 0)" : "";
    }

    // Update step indicator
    const stepIndicator = this.panelElement.querySelector(".tutorial-step-indicator");
    if (stepIndicator) {
      const stepNumber = getTutorialStepNumber(step.phase);
      stepIndicator.textContent = step.indicatorLabel ?? (stepNumber ? `Step ${stepNumber}` : "Step");
    }

    // Back is opt-in because action and battle state cannot be safely rewound.
    const backBtn = this.panelElement.querySelector<HTMLButtonElement>(".tutorial-back-btn");
    if (backBtn) {
      backBtn.style.display = step.allowBack === true ? "" : "none";
    }

    const skipBtn = this.panelElement.querySelector<HTMLButtonElement>(".tutorial-skip-btn");
    if (skipBtn) {
      skipBtn.style.display = step.phase === "complete" ? "none" : "";
      skipBtn.textContent = "Skip";
      skipBtn.setAttribute("aria-label", "Skip tutorial");
    }

    // Update title and description
    const titleEl = this.panelElement.querySelector(".tutorial-title");
    const descEl = this.panelElement.querySelector(".tutorial-description");

    if (titleEl) titleEl.textContent = step.title;
    if (descEl) descEl.textContent = this.resolveStepContent(step);

    const isActionStep = step.waitForAction === true;

    // Update action button
    const actionBtn = this.panelElement.querySelector<HTMLButtonElement>(".tutorial-action-btn");
    if (actionBtn) {
      actionBtn.hidden = false;
      actionBtn.onclick = () => this.handleAction();
      actionBtn.textContent = isActionStep
        ? "To continue, complete the action above"
        : step.actionLabel ?? "Continue";
      actionBtn.disabled = isActionStep;
      // Disabled wait steps use the button's actual text as the full instruction.
      // Avoid the legacy waiting class because its CSS appends a stale parenthetical hint.
      actionBtn.classList.remove("waiting");
    }

    const actionHint = this.panelElement.querySelector<HTMLElement>(".tutorial-action-hint");
    if (actionHint) {
      actionHint.hidden = true;
      actionHint.textContent = "";
    }

    if (step.waitForAction === true) {
      if (this.container) {
        this.container.style.pointerEvents = "none";
      }

      if (this.backdropElement) {
        this.backdropElement.style.pointerEvents = "none";
      }

      if (this.spotlightElement) {
        this.spotlightElement.style.pointerEvents = "none";
      }

      if (this.panelElement) {
        this.panelElement.style.pointerEvents = "none";
        // Re-enable pointer events only on interactive elements within the panel
        const interactiveElements = this.panelElement.querySelectorAll<HTMLElement>(
          "button, a, input, select, textarea"
        );
        interactiveElements.forEach(el => {
          el.style.pointerEvents = "auto";
        });
      }
    } else {
      if (this.container) {
        this.container.style.pointerEvents = "";
      }

      if (this.backdropElement) {
        this.backdropElement.style.pointerEvents = "auto";
      }

      if (this.spotlightElement) {
        this.spotlightElement.style.pointerEvents = "";
      }

      if (this.panelElement) {
        this.panelElement.style.pointerEvents = "";
        // Clear inline styles on interactive elements
        const interactiveElements = this.panelElement.querySelectorAll<HTMLElement>(
          "button, a, input, select, textarea"
        );
        interactiveElements.forEach(el => {
          el.style.pointerEvents = "";
        });
      }
    }

    // Handle highlighting
    tutorialState.clearHighlight();
    if (step.highlightSelector && step.showSpotlight !== false) {
      // Premium anchoring: attempt to ensure the target exists (panels may be closed / DOM may be async)
      this.ensureAnchorTarget(step.highlightSelector);
    } else {
      this.stopDomObserver();
      this.clearAnchorRetry();
      this.hideSpotlight();
    }

    // Position the panel
    this.positionPanel(step);
  }

  private clearAnchorRetry(): void {
    if (this.anchorTimeoutId !== null) {
      window.clearTimeout(this.anchorTimeoutId);
      this.anchorTimeoutId = null;
    }
  }

  private stopDomObserver(): void {
    if (this.domObserver) {
      this.domObserver.disconnect();
      this.domObserver = null;
    }
    if (this.domObserverRafId !== null) {
      cancelAnimationFrame(this.domObserverRafId);
      this.domObserverRafId = null;
    }
    this.domObserverScheduled = false;
  }

  private startDomObserver(): void {
    if (this.domObserver) {
      return;
    }
    this.domObserver = new MutationObserver((records) => {
      if (!this.currentStep?.highlightSelector || records.every(({ target }) => this.container?.contains(target))) {
        return;
      }
      if (records.some(({ target }) => target instanceof HTMLElement && target.id === "screenTransitionStatus") &&
        this.container?.getAttribute("aria-modal") === "true" && !this.container.contains(document.activeElement)) {
        this.focusTutorialStep();
      }

      // Debounce mutation bursts to avoid feedback loops (anchoring itself mutates DOM).
      if (this.domObserverScheduled) {
        return;
      }
      this.domObserverScheduled = true;
      this.domObserverRafId = requestAnimationFrame(() => {
        this.domObserverRafId = null;
        this.domObserverScheduled = false;

        if (!this.currentStep?.highlightSelector) {
          return;
        }
        const selector = this.currentStep.highlightSelector;
        if (this.lastAnchoredSelector === selector) {
          const primaryTarget = this.getPrimaryHighlightTarget(selector);
          if (primaryTarget && primaryTarget !== this.lastAnchoredTarget) {
            this.lastAnchoredTarget = primaryTarget;
            this.scrollTargetIntoView(selector);
          }
          // Dynamic selectors can point to a different card after a row rerenders.
          ensureTutorialState().highlightElement(
            selector,
            this.currentStep.highlightFirstMatch === true
          );
          this.positionSpotlight(selector);
          this.positionPanelForCurrentStep();
          return;
        }

        // If the target exists now (e.g. user opened the correct panel), anchor.
        if (this.getHighlightTargets(selector).length > 0) {
          this.anchorToTarget(selector);
        }
      });
    });

    this.domObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden", "disabled", "aria-hidden", "data-panel-collapsed"]
    });
  }

  private ensureAnchorTarget(selector: string): void {
    this.lastResolvedAnchorSelector = selector;
    this.lastAnchoredSelector = null;
    this.lastAnchoredTarget = null;
    this.anchorAttemptId += 1;
    const attemptId = this.anchorAttemptId;

    // First attempt: if it exists right now, anchor immediately.
    if (this.getHighlightTargets(selector).length > 0) {
      this.anchorToTarget(selector);
      return;
    }

    // Start observing DOM mutations so the spotlight snaps in as soon as the target appears.
    this.startDomObserver();

    // Retry loop: poll briefly because some UI updates are async and don't always produce a mutation we can rely on.
    this.clearAnchorRetry();
    const startedAt = performance.now();
    const timeoutMs = 1200;
    const intervalMs = 120;

    const tick = () => {
      if (attemptId !== this.anchorAttemptId) {
        return;
      }

      if (this.getHighlightTargets(selector).length > 0) {
        this.anchorToTarget(selector);
        return;
      }

      if (performance.now() - startedAt >= timeoutMs) {
        // Graceful fallback: no spotlight; keep the panel visible and centered.
        this.hideSpotlight();
        ensureTutorialState().clearHighlight();
        this.positionPanelForCurrentStep();
        return;
      }

      this.anchorTimeoutId = window.setTimeout(tick, intervalMs);
    };

    this.anchorTimeoutId = window.setTimeout(tick, intervalMs);
  }

  private anchorToTarget(selector: string): void {
    this.clearAnchorRetry();
    this.startDomObserver();

    // Mark as anchored early to avoid mutation feedback loops.
    this.lastAnchoredSelector = selector;
    this.lastAnchoredTarget = this.getPrimaryHighlightTarget(selector);

    // First scroll the target element into view so users can see and interact with it
    this.scrollTargetIntoView(selector);

    const tutorialState = ensureTutorialState();
    tutorialState.highlightElement(selector, this.currentStep?.highlightFirstMatch === true);
    this.positionSpotlight(selector);

    if (this.currentStep) {
      this.positionPanel(this.currentStep);
    }
  }

  /**
   * Scrolls the target element into view if it's not visible in the viewport.
   * Uses immediate scrolling so spotlight and camera positioning stay in sync.
   * After scrolling completes, repositions the spotlight to match the new element location.
   */
  private scrollTargetIntoView(selector: string): void {
    const targetElement = this.getPrimaryHighlightTarget(selector);
    if (!targetElement) return;

    if (this.currentStep && this.isMobileRequisitionStep(this.currentStep)) {
      this.positionPanelForCurrentStep();
      // When there is room for the card, keep the formation name and the quantity
      // together. Nearest-edge scrolling preserves the position on repeated purchases.
      const card = targetElement.closest<HTMLElement>(".allocation-item");
      const list = targetElement.closest<HTMLElement>(".allocation-items");
      const page = targetElement.closest<HTMLElement>(".screen-content");
      const nearest = { behavior: "auto", block: "nearest", inline: "nearest" } as const;
      if (card && list && page && card.offsetHeight <= Math.min(list.clientHeight, page.clientHeight)) {
        card.scrollIntoView(nearest);
      }
      targetElement.scrollIntoView(nearest);
      return;
    }

    // BattleScreen frames map orders and deployment zones. The spotlight follows the
    // map's projected tile and leaves the player's pan and zoom in place.
    if (selector.includes("[data-hex=") || selector.includes("[data-q=") || targetElement.tagName.toLowerCase() === "g") {
      this.positionSpotlight(selector);
      this.positionPanelForCurrentStep();
      return;
    }

    // A compact, bounded sidebar card must sit above the bottom-docked prompt.
    // Native centering uses the whole popup and would put its details behind the prompt.
    // Leave map targets, large boards and desktop placement on their existing paths.
    if (window.innerWidth <= 768 && this.activeMiniTutorial && this.currentStep?.highlightFirstMatch
      && targetElement.closest(".battle-popup")) {
      this.positionPanelForCurrentStep();
      const contentBottom = this.panelElement!.getBoundingClientRect().top - 16;
      this.scrollNearestScrollableAncestorIntoView(targetElement, contentBottom);
      this.positionSpotlight(selector);
      this.positionPanelForCurrentStep();
      return;
    }

    const scrolledAncestor = this.scrollNearestScrollableAncestorIntoView(targetElement);

    const rect = targetElement.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;

    // Add margin so elements aren't right at the edge
    const margin = 100;

    // Check if element is outside the visible viewport (with margin)
    const isOutOfView =
      rect.top < margin ||
      rect.bottom > viewportHeight - margin ||
      rect.left < margin ||
      rect.right > viewportWidth - margin;

    if (isOutOfView) {
      // Avoid smooth-scroll loops that can repeatedly trigger observers/scroll handlers.
      // Keep horizontal position stable; centering wide battle-header targets can shove
      // the mobile map pane off-screen while the tutorial is trying to teach the map.
      targetElement.scrollIntoView({
        behavior: "auto",
        block: "center",
        inline: "nearest"
      });
      this.resetBattlePaneHorizontalScroll();

      // Reposition immediately since auto scroll completes synchronously.
      this.positionSpotlight(selector);
      this.positionPanelForCurrentStep();
      window.requestAnimationFrame(() => {
        this.resetBattlePaneHorizontalScroll();
        this.positionSpotlight(selector);
        this.positionPanelForCurrentStep();
      });
    } else if (scrolledAncestor) {
      this.positionSpotlight(selector);
      this.positionPanelForCurrentStep();
      window.requestAnimationFrame(() => {
        this.positionSpotlight(selector);
        this.positionPanelForCurrentStep();
      });
    }
  }

  private scrollNearestScrollableAncestorIntoView(targetElement: HTMLElement, contentBottom?: number): boolean {
    let ancestor = targetElement.parentElement;
    while (ancestor && ancestor !== document.body) {
      const styles = window.getComputedStyle(ancestor);
      const canScrollVertically =
        /(auto|scroll)/.test(styles.overflowY) &&
        ancestor.scrollHeight > ancestor.clientHeight + 1;

      if (canScrollVertically) {
        const targetRect = targetElement.getBoundingClientRect();
        const ancestorRect = ancestor.getBoundingClientRect();
        const targetTop = targetRect.top - ancestorRect.top + ancestor.scrollTop;
        const visibleTop = contentBottom === undefined ? ancestorRect.top : Math.max(0, ancestorRect.top) + 8;
        const visibleBottom = contentBottom === undefined ? ancestorRect.top + ancestor.clientHeight
          : Math.min(ancestorRect.bottom, contentBottom);
        const centeredTop = targetTop - (visibleTop - ancestorRect.top)
          - Math.max(0, (visibleBottom - visibleTop - targetRect.height) / 2);
        const maxScroll = ancestor.scrollHeight - ancestor.clientHeight;
        const nextScroll = Math.max(0, Math.min(maxScroll, centeredTop));
        if (Math.abs(ancestor.scrollTop - nextScroll) > 1) {
          ancestor.scrollTop = nextScroll;
          return true;
        }
        return false;
      }
      ancestor = ancestor.parentElement;
    }
    return false;
  }

  private resetBattlePaneHorizontalScroll(): void {
    document
      .querySelectorAll<HTMLElement>(".battle-map-pane, .map-shell, .battle-main")
      .forEach((element) => {
        if (element.scrollLeft !== 0) {
          element.scrollLeft = 0;
        }
      });
  }

  /**
   * Repositions the panel for the current step after scroll/resize events.
   */
  private positionPanelForCurrentStep(): void {
    if (this.currentStep) {
      this.positionPanel(this.currentStep);
    }
  }

  /**
   * Positions the spotlight around the highlighted element.
   */
  private positionSpotlight(selector: string): void {
    if (!this.spotlightElement) return;

    const bounds = this.getHighlightBounds(selector);
    if (!bounds) {
      this.hideSpotlight();
      return;
    }

    const padding = 8;

    const left = Math.max(0, bounds.left - padding);
    const top = Math.max(0, bounds.top - padding);
    const right = Math.min(window.innerWidth, bounds.right + padding);
    const bottom = Math.min(window.innerHeight, bounds.bottom + padding);

    this.spotlightElement.style.left = `${left}px`;
    this.spotlightElement.style.top = `${top}px`;
    this.spotlightElement.style.width = `${Math.max(0, right - left)}px`;
    this.spotlightElement.style.height = `${Math.max(0, bottom - top)}px`;
    this.spotlightElement.classList.remove("hidden");
  }

  /**
   * Hides the spotlight.
   */
  private hideSpotlight(): void {
    if (this.spotlightElement) {
      this.spotlightElement.classList.add("hidden");
    }
  }

  /**
   * Positions the tutorial panel based on the step configuration.
   */
  private positionPanel(step: TutorialStep): void {
    if (!this.panelElement) return;

    // Reset positioning
    this.panelElement.style.removeProperty("left");
    this.panelElement.style.removeProperty("right");
    this.panelElement.style.removeProperty("top");
    this.panelElement.style.removeProperty("bottom");
    this.panelElement.style.removeProperty("transform");
    this.panelElement.style.removeProperty("--tutorial-dock-top");
    this.panelElement.style.removeProperty("--tutorial-target-bottom");

    const phaseClass = `tutorial-phase-${step.phase.replace(/[^a-z0-9_-]/gi, "-")}`;
    const waitClass = step.waitForAction === true ? " tutorial-wait-step" : "";
    const battleDockClass = this.isTopDockedBattleStep(step) ? " tutorial-battle-docked" : "";
    const boundedCardClass = this.activeMiniTutorial && step.highlightFirstMatch ? " tutorial-bounded-card" : "";
    const requisitionDockClass = this.isMobileRequisitionStep(step) ? " tutorial-requisition-docked" : "";
    const panelClass = `tutorial-panel tutorial-position-${step.position} ${phaseClass}${waitClass}${battleDockClass}${boundedCardClass}${requisitionDockClass}`;
    if (this.panelElement.className !== panelClass) this.panelElement.className = panelClass;

    if (requisitionDockClass) {
      const precombat = document.getElementById("precombatScreen");
      const dock = this.panelElement.getBoundingClientRect();
      const clearance = `${Math.max(0, Math.ceil(window.innerHeight - dock.top) + 8)}px`;
      if (precombat && precombat.style.getPropertyValue("--tutorial-requisition-clearance") !== clearance) {
        precombat.style.setProperty("--tutorial-requisition-clearance", clearance);
      }
      this.updateArrow(step);
      return;
    }

    // Viewport boundaries with minimum margin
    const viewportMargin = 20;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // Use actual rendered size so we never guess wrong and end up off-screen.
    const panelRect = this.panelElement.getBoundingClientRect();
    const panelWidth = Math.max(1, panelRect.width || 380);
    const panelHeight = Math.max(1, panelRect.height || 280);

    if (this.isTopDockedBattleStep(step)) {
      const battleHeader = document.querySelector<HTMLElement>(".battle-map-header");
      const headerRect = battleHeader?.getBoundingClientRect();
      const compactLayout = viewportWidth <= 768;
      const preferredTop = (headerRect?.bottom ?? viewportMargin) + (compactLayout ? 8 : 12);
      const maxTop = Math.max(viewportMargin, viewportHeight - panelHeight - viewportMargin);
      let dockTop = Math.max(viewportMargin, Math.min(preferredTop, maxTop));
      if (compactLayout && step.phase === "intel_overlay_expand") {
        const card = document.getElementById("battleIntelOverlay")?.getBoundingClientRect();
        if (card && card.top < dockTop + panelHeight && card.bottom + 12 <= maxTop) {
          dockTop = Math.max(dockTop, card.bottom + 12);
        }
      }
      this.panelElement.style.setProperty("--tutorial-dock-top", `${dockTop}px`);
      this.panelElement.style.right = `${viewportMargin}px`;
      this.panelElement.style.top = `${dockTop}px`;
      this.updateArrow(step);
      return;
    }

    if (step.position === "center") {
      this.panelElement.style.left = "50%";
      this.panelElement.style.top = "50%";
      this.panelElement.style.transform = "translate(-50%, -50%)";
      this.updateArrow(step);
      return;
    }

    const clamp = (value: number, min: number, max: number): number => {
      if (Number.isNaN(value)) return min;
      return Math.max(min, Math.min(value, max));
    };

    const getPanelRect = (): DOMRect => this.panelElement!.getBoundingClientRect();
    const overlaps = (a: DOMRect, b: DOMRect): boolean => {
      return !(
        a.right <= b.left ||
        a.left >= b.right ||
        a.bottom <= b.top ||
        a.top >= b.bottom
      );
    };

    const nudgeWithinViewport = (): void => {
      const rect = getPanelRect();
      const maxLeft = viewportWidth - rect.width - viewportMargin;
      const maxTop = viewportHeight - rect.height - viewportMargin;
      const desiredLeft = clamp(rect.left, viewportMargin, maxLeft);
      const desiredTop = clamp(rect.top, viewportMargin, maxTop);
      const dx = desiredLeft - rect.left;
      const dy = desiredTop - rect.top;
      if (dx !== 0 || dy !== 0) {
        const currentLeft = parseFloat(this.panelElement!.style.left || "0");
        const currentTop = parseFloat(this.panelElement!.style.top || "0");

        if (this.panelElement!.style.left) {
          this.panelElement!.style.left = `${currentLeft + dx}px`;
        } else if (this.panelElement!.style.right) {
          const currentRight = parseFloat(this.panelElement!.style.right || "0");
          this.panelElement!.style.right = `${currentRight - dx}px`;
        } else {
          this.panelElement!.style.left = `${desiredLeft}px`;
        }

        if (this.panelElement!.style.top) {
          this.panelElement!.style.top = `${currentTop + dy}px`;
        } else if (this.panelElement!.style.bottom) {
          const currentBottom = parseFloat(this.panelElement!.style.bottom || "0");
          this.panelElement!.style.bottom = `${currentBottom - dy}px`;
        } else {
          this.panelElement!.style.top = `${desiredTop}px`;
        }
      }
    };

    // Position relative to highlighted element if one exists
    if (step.highlightSelector) {
      const targetElement = this.getPrimaryHighlightTarget(step.highlightSelector);
      if (targetElement) {
        const rect = targetElement.getBoundingClientRect();
        const offset = 20;

        const idealCenteredTop = rect.top + rect.height / 2 - panelHeight / 2;
        const centeredTop = Math.max(
          viewportMargin,
          Math.min(idealCenteredTop, viewportHeight - panelHeight - viewportMargin)
        );

        const idealCenteredLeft = rect.left + rect.width / 2 - panelWidth / 2;
        const centeredLeft = Math.max(
          viewportMargin,
          Math.min(idealCenteredLeft, viewportWidth - panelWidth - viewportMargin)
        );

        switch (step.position) {
          case "left": {
            const idealRight = viewportWidth - rect.left + offset;
            // Calculate where the top would be (centered on target)
            const idealTop = rect.top + rect.height / 2 - panelHeight / 2;
            // Clamp to viewport bounds
            const clampedTop = Math.max(viewportMargin, Math.min(idealTop, viewportHeight - panelHeight - viewportMargin));

            // Clamp the right position so the panel stays fully on-screen.
            const minRight = viewportMargin;
            const maxRight = viewportWidth - panelWidth - viewportMargin;
            const clampedRight = clamp(idealRight, minRight, maxRight);

            this.panelElement.style.right = `${clampedRight}px`;
            this.panelElement.style.top = `${clampedTop}px`;
            // Don't use transform since we're manually positioning
            break;
          }
          case "right": {
            const leftPos = rect.right + offset;
            const idealTop = rect.top + rect.height / 2 - panelHeight / 2;
            const clampedTop = Math.max(viewportMargin, Math.min(idealTop, viewportHeight - panelHeight - viewportMargin));

            const clampedLeft = Math.max(viewportMargin, Math.min(leftPos, viewportWidth - panelWidth - viewportMargin));

            this.panelElement.style.left = `${clampedLeft}px`;
            this.panelElement.style.top = `${clampedTop}px`;
            break;
          }
          case "top": {
            const bottomPos = viewportHeight - rect.top + offset;
            const idealLeft = rect.left + rect.width / 2 - panelWidth / 2;
            const clampedLeft = Math.max(viewportMargin, Math.min(idealLeft, viewportWidth - panelWidth - viewportMargin));

            const panelBottomInPx = Math.max(viewportMargin, Math.min(bottomPos, viewportHeight - panelHeight - viewportMargin));

            this.panelElement.style.left = `${clampedLeft}px`;
            this.panelElement.style.bottom = `${panelBottomInPx}px`;
            this.panelElement.style.setProperty("--tutorial-target-bottom", `${panelBottomInPx}px`);
            break;
          }
          case "bottom": {
            const topPos = rect.bottom + offset;
            const idealLeft = rect.left + rect.width / 2 - panelWidth / 2;
            const clampedLeft = Math.max(viewportMargin, Math.min(idealLeft, viewportWidth - panelWidth - viewportMargin));

            const clampedTop = Math.max(viewportMargin, Math.min(topPos, viewportHeight - panelHeight - viewportMargin));

            this.panelElement.style.left = `${clampedLeft}px`;
            this.panelElement.style.top = `${clampedTop}px`;
            break;
          }
        }

        // Final safety: keep inside viewport and avoid covering the highlighted target.
        nudgeWithinViewport();

        const panelNow = getPanelRect();
        const targetNow = rect;
        if (overlaps(panelNow, targetNow)) {
          // Try flipping to the opposite side if possible.
          if (step.position === "left") {
            const leftPos = rect.right + offset;
            const clampedLeft = clamp(leftPos, viewportMargin, viewportWidth - panelWidth - viewportMargin);
            this.panelElement.style.removeProperty("right");
            this.panelElement.style.left = `${clampedLeft}px`;
            this.panelElement.style.top = `${centeredTop}px`;
          } else if (step.position === "right") {
            const idealRight = viewportWidth - rect.left + offset;
            const clampedRight = clamp(idealRight, viewportMargin, viewportWidth - panelWidth - viewportMargin);
            this.panelElement.style.removeProperty("left");
            this.panelElement.style.right = `${clampedRight}px`;
            this.panelElement.style.top = `${centeredTop}px`;
          } else if (step.position === "top") {
            const topPos = rect.bottom + offset;
            const clampedTop2 = clamp(topPos, viewportMargin, viewportHeight - panelHeight - viewportMargin);
            this.panelElement.style.removeProperty("bottom");
            this.panelElement.style.top = `${clampedTop2}px`;
            this.panelElement.style.left = `${centeredLeft}px`;
          } else if (step.position === "bottom") {
            const bottomPos = viewportHeight - rect.top + offset;
            const clampedBottom = clamp(bottomPos, viewportMargin, viewportHeight - panelHeight - viewportMargin);
            this.panelElement.style.removeProperty("top");
            this.panelElement.style.bottom = `${clampedBottom}px`;
            this.panelElement.style.left = `${centeredLeft}px`;
          }
          nudgeWithinViewport();
        }
        // Wide sidebar rows cannot always leave room at either side of the popup.
        // Use a clear vertical edge when it fits, without changing large-board placement.
        if (boundedCardClass && viewportWidth > 768 && overlaps(getPanelRect(), rect)) {
          const above = rect.top - panelHeight - offset;
          const below = rect.bottom + offset;
          const clearTop = above >= viewportMargin ? above
            : below + panelHeight <= viewportHeight - viewportMargin ? below : null;
          if (clearTop !== null) {
            this.panelElement.style.removeProperty("right");
            this.panelElement.style.removeProperty("bottom");
            this.panelElement.style.left = `${centeredLeft}px`;
            this.panelElement.style.top = `${clearTop}px`;
          } else {
            // Short desktops can fit the card and prompt, but not around a centered card.
            // Move the card into the upper reading area using the same popup scroller.
            const promptTop = viewportHeight - panelHeight - viewportMargin;
            this.panelElement.style.removeProperty("right");
            this.panelElement.style.removeProperty("bottom");
            this.panelElement.style.left = `${centeredLeft}px`;
            this.panelElement.style.top = `${promptTop}px`;
            this.scrollNearestScrollableAncestorIntoView(targetElement, promptTop - offset);
            this.positionSpotlight(step.highlightSelector);
          }
        }
        this.updateArrow(step);
        return;
      }

      // If the highlight target isn't present (user changed tabs/panels), fall back to a safe center position.
      this.panelElement.style.left = "50%";
      this.panelElement.style.top = "50%";
      this.panelElement.style.transform = "translate(-50%, -50%)";
      this.updateArrow(step);
      return;
    }

    // Default positioning when no target - centered in viewport quadrant
    switch (step.position) {
      case "left":
        this.panelElement.style.left = `${viewportMargin}px`;
        this.panelElement.style.top = "50%";
        this.panelElement.style.transform = "translateY(-50%)";
        break;
      case "right":
        this.panelElement.style.right = `${viewportMargin}px`;
        this.panelElement.style.top = "50%";
        this.panelElement.style.transform = "translateY(-50%)";
        break;
      case "top":
        this.panelElement.style.left = "50%";
        this.panelElement.style.top = `${viewportMargin}px`;
        this.panelElement.style.transform = "translateX(-50%)";
        break;
      case "bottom":
        this.panelElement.style.left = "50%";
        this.panelElement.style.bottom = `${viewportMargin}px`;
        this.panelElement.style.transform = "translateX(-50%)";
        break;
    }
    this.updateArrow(step);
  }

  /**
   * Projects the arrow from the final layout, including flips, clamping and re-anchoring.
   */
  private updateArrow(step: TutorialStep): void {
    if (!this.panelElement) return;

    const arrow = this.panelElement.querySelector<HTMLElement>(".tutorial-arrow");
    if (!arrow) return;

    const target = step.arrowDirection && !this.isTopDockedBattleStep(step) && step.highlightSelector
      ? this.getHighlightTargets(step.highlightSelector)[0] : undefined;
    if (!target) {
      if (!arrow.classList.contains("hidden")) arrow.classList.add("hidden");
      return;
    }

    // Authored direction opts into a pointer, but cannot override where layout
    // actually put the prompt. Normalize by panel size to choose its facing edge.
    const panelRect = this.panelElement.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const dx = (targetRect.left + targetRect.right - panelRect.left - panelRect.right) / Math.max(1, panelRect.width);
    const dy = (targetRect.top + targetRect.bottom - panelRect.top - panelRect.bottom) / Math.max(1, panelRect.height);
    const direction = Math.abs(dx) > Math.abs(dy)
      ? (dx < 0 ? "left" : "right")
      : (dy < 0 ? "up" : "down");
    const className = `tutorial-arrow tutorial-arrow-${direction}`;
    // Layout observers see class changes; do not emit a fresh mutation for an unchanged projection.
    if (arrow.className !== className) arrow.className = className;
  }

  /**
   * Shows the tutorial overlay.
   */
  private show(): void {
    if (!this.container?.classList.contains("hidden")) return;
    const active = document.activeElement;
    this.focusBeforeOpening = active instanceof HTMLElement && !this.isScreenTransitionActive() ? active : null;
    this.container.classList.remove("hidden");
  }

  /**
   * Hides the tutorial overlay.
   */
  private hide(): void {
    const restoreFocus = this.container?.contains(document.activeElement);
    if (this.container) {
      this.container.classList.add("hidden");
    }
    this.activeMiniTutorial = null;
    this.activeMiniTutorialStepIndex = 0;
    this.currentStep = null;
    this.lastRenderedPhase = null;
    this.stopDomObserver();
    this.clearAnchorRetry();
    this.hideSpotlight();
    ensureTutorialState().clearHighlight();
    if (restoreFocus) {
      const origin = this.focusBeforeOpening;
      const destination = origin && origin !== document.body && origin.getClientRects().length > 0
        ? origin
        : document.querySelector<HTMLElement>("#app .screen[aria-hidden='false']");
      if (destination?.classList.contains("screen") && !destination.hasAttribute("tabindex")) destination.tabIndex = -1;
      destination?.focus({ preventScroll: true });
    }
    this.focusBeforeOpening = null;
  }

  private dismissSidebarMiniTutorial(): void {
    this.hide();
  }

  private getSeenSidebarMiniTutorials(): Set<SidebarMiniTutorialKey> {
    if (typeof window === "undefined" || !window.sessionStorage) {
      return new Set();
    }

    try {
      const rawValue = window.sessionStorage.getItem(this.sidebarMiniTutorialStorageKey);
      if (!rawValue) {
        return new Set();
      }

      const parsed = JSON.parse(rawValue);
      if (!Array.isArray(parsed)) {
        return new Set();
      }

      return new Set(
        parsed.filter((key): key is SidebarMiniTutorialKey =>
          typeof key === "string" && getSidebarMiniTutorial(key) !== null
        )
      );
    } catch {
      return new Set();
    }
  }

  private hasSeenSidebarMiniTutorial(key: SidebarMiniTutorialKey): boolean {
    return this.getSeenSidebarMiniTutorials().has(key);
  }

  private markSidebarMiniTutorialSeen(key: SidebarMiniTutorialKey): void {
    if (typeof window === "undefined" || !window.sessionStorage) {
      return;
    }

    try {
      const seen = this.getSeenSidebarMiniTutorials();
      seen.add(key);
      window.sessionStorage.setItem(this.sidebarMiniTutorialStorageKey, JSON.stringify(Array.from(seen)));
    } catch {
      // Storage can be disabled in private contexts; the brief can still run without persistence.
    }
  }

  /**
   * Handles the skip button click.
   */
  private handleSkip(): void {
    if (this.activeMiniTutorial) {
      this.markSidebarMiniTutorialSeen(this.activeMiniTutorial.key);
      this.dismissSidebarMiniTutorial();
      return;
    }

    ensureTutorialState().skipTutorial();
  }

  /**
   * Handles the back button click.
   */
  private handleBack(): void {
    if (this.activeMiniTutorial) {
      this.dismissSidebarMiniTutorial();
      return;
    }

    if (!this.currentStep || this.currentStep.allowBack !== true) return;

    const previousPhase = getPreviousPhase(this.currentStep.phase);
    if (previousPhase) {
      const tutorialState = ensureTutorialState();
      tutorialState.jumpToPhase(previousPhase);
    }
  }

  private isTopDockedBattleStep(step: TutorialStep): boolean {
    return TOP_DOCKED_BATTLE_PHASES.has(step.phase);
  }

  /** Keeps precombat orders in the same mobile dock through the deployment handoff. */
  private isMobileRequisitionStep(step: TutorialStep): boolean {
    return window.innerWidth <= 768 && step.waitForAction === true && REQUISITION_PHASES.has(step.phase);
  }

  /**
   * Handles the action button click.
   */
  private handleAction(): void {
    if (this.activeMiniTutorial) {
      const miniStep = this.activeMiniTutorial.steps[this.activeMiniTutorialStepIndex];
      if (miniStep?.waitForActionSelector && document.querySelector(miniStep.waitForActionSelector)) {
        return;
      }
      this.advanceSidebarMiniTutorial();
      return;
    }

    const tutorialState = ensureTutorialState();
    const activeStep = getTutorialStep(tutorialState.getCurrentPhase()) ?? this.currentStep;
    if (!activeStep) return;

    // Required-action steps advance from the highlighted UI action, not from this button.
    if (activeStep.waitForAction) {
      return;
    }

    // Get next phase and advance
    const nextPhase = getNextPhase(activeStep.phase);
    if (nextPhase) {
      const nextStep = getTutorialStep(nextPhase);
      tutorialState.advancePhase(nextPhase, nextStep?.waitForAction !== true);
    } else {
      tutorialState.endTutorial();
    }
  }

  /**
   * Manually triggers completion of the current step's action.
   * Called by external code when a required action is performed.
   */
  completeCurrentAction(): void {
    const tutorialState = ensureTutorialState();
    tutorialState.setCanProceed(true);
  }

  /**
   * Checks if the tutorial is currently on a specific phase.
   */
  isOnPhase(phase: TutorialPhase): boolean {
    return ensureTutorialState().getCurrentPhase() === phase;
  }

  private resolveStepContent(step: TutorialStep): string {
    if (step.phase !== "complete" || !step.content.includes("{generalName}")) {
      return step.content;
    }

    let generalName = "";
    try {
      ensureRosterInitialized();
      const selectedGeneralId = window.localStorage.getItem("selectedGeneralId");
      const general = selectedGeneralId ? findGeneralById(selectedGeneralId) : null;
      generalName = general?.identity?.name?.trim() ?? "";
    } catch {
      generalName = "";
    }

    return step.content.replace("{generalName}", generalName ? ` ${generalName}` : "");
  }
}

// Singleton instance
let tutorialOverlayInstance: TutorialOverlay | null = null;

/**
 * Returns the singleton TutorialOverlay instance.
 */
export function ensureTutorialOverlay(): TutorialOverlay {
  if (!tutorialOverlayInstance) {
    tutorialOverlayInstance = new TutorialOverlay();
  }
  return tutorialOverlayInstance;
}
