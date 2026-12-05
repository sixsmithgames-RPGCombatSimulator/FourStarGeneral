/** Keyboard cursor for the tactical map. Browsing never changes the acting formation. */
interface BattleMapKeyboardActions {
  cell(key: string): SVGGElement | undefined;
  selection(): string | null;
  targets(): Iterable<string>;
  describe(key: string): string;
  reveal(key: string): void;
  activate(key: string): void;
  cancel(): void;
}

/** Owns keyboard focus and delegates all tactical orders to the existing map action path. */
export class BattleMapKeyboard {
  private cursor: SVGGElement | undefined;
  private key: string | null = null;

  constructor(private readonly map: HTMLElement, private readonly actions: BattleMapKeyboardActions) {
    map.addEventListener("keydown", this.onKeydown);
    map.addEventListener("focus", this.onFocus);
    map.addEventListener("blur", this.onBlur);
  }

  /** Moves focus to the map when an order opens a target picker. */
  focus(): void {
    this.map.focus({ preventScroll: true });
  }

  /** Restores the order target when a modal returns focus to the battlefield. */
  restoreTarget(key: string): void {
    if (this.map === document.activeElement) this.moveCursor(key, false);
  }

  /** Releases the cursor and the listeners mounted on the map. */
  dispose(): void {
    this.onBlur();
    this.map.removeEventListener("keydown", this.onKeydown);
    this.map.removeEventListener("focus", this.onFocus);
    this.map.removeEventListener("blur", this.onBlur);
  }

  private readonly onFocus = (): void => {
    const next = this.actions.selection() ?? this.actions.targets()[Symbol.iterator]().next().value;
    if (typeof next === "string") this.moveCursor(next, false);
  };

  private readonly onBlur = (): void => {
    this.cursor?.removeAttribute("data-keyboard-cursor");
    this.cursor = undefined;
  };

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.target !== this.map || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "Enter":
      case " ":
        event.preventDefault();
        if (!event.repeat && this.key && this.actions.cell(this.key)) this.actions.activate(this.key);
        return;
      case "Escape":
        event.preventDefault();
        if (!event.repeat) this.actions.cancel();
        return;
      case "PageUp":
      case "PageDown": {
        event.preventDefault();
        const targets = Array.from(new Set(this.actions.targets()));
        if (!targets.length) return;
        const currentIndex = this.key === null ? -1 : targets.indexOf(this.key);
        const direction = event.key === "PageDown" ? 1 : -1;
        const nextIndex = currentIndex < 0 ? (direction > 0 ? 0 : targets.length - 1)
          : (currentIndex + direction + targets.length) % targets.length;
        this.moveCursor(targets[nextIndex]);
        return;
      }
      case "ArrowUp": case "ArrowDown": case "ArrowLeft": case "ArrowRight": {
        event.preventDefault();
        if (!this.key) return;
        const [col, row] = this.key.split(",").map(Number);
        const nextCol = col + Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
        const nextRow = row + Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
        this.moveCursor(`${nextCol},${nextRow}`);
      }
    }
  };

  private moveCursor(key: string, reveal = true): void {
    const cell = this.actions.cell(key);
    if (!cell) return;
    this.onBlur();
    this.key = key;
    this.cursor = cell;
    cell.setAttribute("data-keyboard-cursor", "true");
    const status = this.map.querySelector("[data-keyboard-location]");
    if (status) status.textContent = this.actions.describe(key);
    if (reveal) this.actions.reveal(key);
  }
}
