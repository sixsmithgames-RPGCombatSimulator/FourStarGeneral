/** Player-facing command choices for a single operational interval. */
export interface CampaignEngagementDecisionView {
  readonly id: string;
  readonly kind: "attack" | "defense";
  readonly from: string | null;
  readonly to: string;
  readonly gridRoute: string;
  readonly recommendation: string;
  readonly formationCount: number;
  readonly formationNames?: readonly string[];
  readonly blockedReason: string | null;
  readonly withdrawalBlockedReason?: string | null;
  readonly legacyResumeOnly?: boolean;
}

/** Each action is dispatched back through the campaign screen and its state boundary. */
export type CampaignEngagementDecisionAction = "command" | "delegate" | "withdraw" | "reinforce" | "cancel" | "locate";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = ""): HTMLElementTagNameMap[K] {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);
  node.textContent = text;
  return node;
}

/** Keeps pending attacks and enemy offensives available from the command bar on every workspace. */
export class CampaignEngagementDesk {
  private readonly trigger = element("button");
  private readonly dialog = element("dialog");
  private readonly header = element("h2", "Engagements");
  private readonly availability = element("p");
  private readonly list = element("div");
  private readonly closeButton = element("button", "Close");
  private readonly notice = element("p");
  private invoker: HTMLElement | null = null;

  public constructor(root: HTMLElement, private readonly dispatch: (action: CampaignEngagementDecisionAction, id: string) => void) {
    this.trigger.type = "button";
    this.trigger.hidden = true;
    this.trigger.className = "campaign-engagement-desk-trigger";
    this.trigger.setAttribute("aria-haspopup", "dialog");
    this.trigger.addEventListener("click", () => this.open());
    root.querySelector("#campaignCommandSession")?.prepend(this.trigger);

    this.dialog.className = "campaign-engagement-desk";
    this.header.id = "campaignEngagementDeskTitle";
    this.dialog.setAttribute("aria-labelledby", this.header.id);
    this.availability.className = "campaign-engagement-desk__availability";
    this.notice.className = "campaign-engagement-desk__notice";
    this.notice.setAttribute("role", "status");
    this.list.className = "campaign-engagement-desk__list";
    this.closeButton.type = "button";
    this.closeButton.addEventListener("click", () => this.close());
    this.dialog.append(this.header, this.availability, this.notice, this.list, this.closeButton);
    this.dialog.addEventListener("keydown", (event) => event.stopPropagation());
    this.dialog.addEventListener("close", () => this.invoker?.focus({ preventScroll: true }));
    root.append(this.dialog);
  }

  /** Refreshes the current decision list and keeps focus on an equivalent control after rerender. */
  public render(decisions: readonly CampaignEngagementDecisionView[], mayCommand: boolean, claimedEngagementId: string | null): void {
    const pendingDefense: boolean = decisions.some((decision) => decision.kind === "defense");
    this.trigger.hidden = decisions.length === 0;
    this.trigger.textContent = pendingDefense ? "Enemy offensive" : `Engagements ${decisions.length}`;
    this.trigger.dataset.urgent = `${pendingDefense}`;
    this.trigger.setAttribute("aria-label", `${this.trigger.textContent}, ${decisions.length} pending`);
    this.availability.textContent = mayCommand
      ? "You can take tactical command of one engagement this three-hour turn."
      : "Tactical command has been used this turn. The next three-hour turn brings a new opportunity.";
    const focused: string | undefined = (document.activeElement as HTMLElement | null)?.dataset.engagementDecision;
    const wasInList: boolean = this.list.contains(document.activeElement);
    const controls: HTMLButtonElement[] = [];
    const actionButton = (decision: CampaignEngagementDecisionView, action: CampaignEngagementDecisionAction, label: string): HTMLButtonElement => {
      const button: HTMLButtonElement = element("button", label);
      button.type = "button";
      button.dataset.engagementDecision = `${decision.id}:${action}`;
      button.dataset.engagementAction = action;
      button.addEventListener("click", () => {
        if (this.dialog.open && button.isConnected) this.dispatch(action, decision.id);
      });
      controls.push(button);
      return button;
    };
    this.list.replaceChildren(...decisions.map((decision) => {
      const card: HTMLElement = element("article");
      card.dataset.kind = decision.kind;
      const label: string = decision.kind === "defense" ? "Enemy offensive" : "Attack planned";
      const route: string = decision.from ? `${decision.from} → ${decision.to}` : decision.to;
      const summary: HTMLElement = element("div");
      summary.className = "campaign-engagement-desk__route";
      summary.append(element("span", label), element("h3", route), element("small", decision.gridRoute));
      const actions: HTMLElement = element("div");
      actions.className = "campaign-engagement-desk__actions";
      const claimed: boolean = decision.id === claimedEngagementId;
      const command: HTMLButtonElement = actionButton(decision, "command", claimed || decision.legacyResumeOnly ? "Resume battle briefing" : "Take tactical command");
      command.disabled = (!mayCommand && !claimed) || Boolean(decision.blockedReason);
      const delegate: HTMLButtonElement = actionButton(decision, "delegate", decision.kind === "defense" ? "Let local commanders defend" : "Let local commanders attack");
      delegate.disabled = Boolean(decision.blockedReason) || claimed;
      actions.append(command);
      if (!decision.legacyResumeOnly) actions.append(delegate);
      actions.append(actionButton(decision, "locate", "Show on map"));
      if (decision.kind === "attack" && !decision.legacyResumeOnly) {
        actions.append(actionButton(decision, "cancel", "Cancel plan"));
      } else if (decision.kind === "defense") {
        const withdraw: HTMLButtonElement = actionButton(decision, "withdraw", "Withdraw defenders");
        withdraw.disabled = claimed || Boolean(decision.withdrawalBlockedReason);
        actions.append(withdraw, actionButton(decision, "reinforce", "Plan reinforcements"));
      }
      card.append(summary, element("p", decision.recommendation));
      if (decision.formationNames?.length) {
        const roster: HTMLDetailsElement = element("details");
        const names: HTMLUListElement = element("ul");
        names.append(...decision.formationNames.map((name) => element("li", name)));
        roster.append(element("summary", `Recommended formations (${decision.formationCount})`), names);
        card.append(roster);
      } else if (decision.formationCount > 0) {
        card.append(element("p", `${decision.formationCount} friendly formation${decision.formationCount === 1 ? "" : "s"} recommended.`));
      }
      if (decision.blockedReason) card.append(element("p", decision.blockedReason));
      else if (!decision.legacyResumeOnly) card.append(element("p", decision.kind === "defense"
        ? "Local commanders resolve the defense now. Review the result and losses in Reports."
        : "Local commanders use the recommended formations and resolve the attack now. Taking command opens the battle briefing so you can choose which formations to send."));
      if (decision.kind === "defense") card.append(element("p", decision.withdrawalBlockedReason
        ?? "Withdrawing gives up this position and moves its defenders back to friendly ground."));
      card.append(actions);
      return card;
    }));
    if (decisions.length === 0) this.list.append(element("p", "No engagements await a decision."));
    if (this.dialog.open && wasInList) {
      (controls.find((button) => !button.disabled && button.dataset.engagementDecision === focused) ?? this.closeButton).focus();
    }
  }

  /** Opens the command register without advancing time or committing an engagement. */
  public open(): void {
    if (this.dialog.open) return;
    this.invoker = document.activeElement instanceof HTMLElement ? document.activeElement : this.trigger;
    this.setNotice("");
    this.dialog.showModal();
    this.closeButton.focus();
  }

  /** Returns focus to the player's prior decision surface when available. */
  public close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  /** Removes the command surfaces when the owning campaign screen is disposed. */
  public dispose(): void {
    this.close();
    this.dialog.remove();
    this.trigger.remove();
  }

  /** Announces an outcome or a state-owned blocking reason in the current command surface. */
  public setNotice(message: string): void {
    this.notice.hidden = !message;
    this.notice.textContent = message;
  }

  /** Offers eligible staging points before handing off to the regular movement order planner. */
  public chooseReinforcementOrigin(
    destination: string,
    origins: readonly { key: string; label: string }[],
    onChoose: (key: string) => void,
    onBack: () => void
  ): void {
    const prompt: HTMLElement = element("p", `Choose a force to move toward ${destination}. Reinforcements travel on the campaign clock and arrive after this defensive decision.`);
    const selection: HTMLSelectElement = element("select");
    selection.setAttribute("aria-label", "Reinforcement origin");
    selection.append(...origins.map((origin) => new Option(origin.label, origin.key)));
    const review: HTMLButtonElement = element("button", "Review movement order");
    review.type = "button";
    review.disabled = origins.length === 0;
    review.addEventListener("click", () => onChoose(selection.value));
    const back: HTMLButtonElement = element("button", "Back to engagements");
    back.type = "button";
    back.addEventListener("click", onBack);
    const controls: HTMLElement = element("div");
    controls.className = "campaign-engagement-desk__actions";
    if (origins.length) controls.append(selection, review);
    else controls.append(element("p", "No ready formation has a valid movement route to this position."));
    controls.append(back);
    this.list.replaceChildren(prompt, controls);
    (origins.length ? selection : back).focus();
  }
}
