import "./domEnvironment.js";
import { registerTest } from "./harness.js";
import { BattleScreen } from "../src/ui/screens/BattleScreen";
import type { AttackResult } from "../src/core/Combat";
import type { Axial, ScenarioUnit } from "../src/core/types";
import { ensureDeploymentState } from "../src/state/DeploymentState";
import { formatExpectedContacts, formatShotAccuracy } from "../src/ui/presentation/BattleDamagePresentation";

registerTest("FIRE_FORECAST_DISTINGUISHES_SMALL_POSITIVE_CHANCES_FROM_NO_CONTACT", async ({ Then }) => {
  await Then("zero remains zero and low positive forecasts stay visibly positive", () => {
    const labels = [0, 0.004, 0.24, 22.38705].map(formatShotAccuracy);
    if (labels.join(",") !== "0%,<0.1%,0.2%,22.4%" || formatExpectedContacts(0.002) !== "<0.01" ||
      formatExpectedContacts(0.04) !== "0.04") {
      throw new Error(`Forecast precision must distinguish no hit chance from a low one. Received ${labels.join(", ")}.`);
    }
  });
});

registerTest("BATTLESCREEN_ATTACK_DIALOG_EXPLAINS_AT_GUN_RANGE_AND_PENETRATION_MATH", async ({ Given, When, Then }) => {
  const root = document.createElement("div");
  root.id = "battleScreen";
  root.innerHTML = `
    <div id="battleAttackConfirm" class="battle-dialog hidden" aria-hidden="true">
      <div class="battle-dialog__surface">
        <div class="attack-stance-selector">
          <label class="stance-label">Combat Stance:</label>
          <div class="stance-buttons">
            <button type="button" id="stanceAssault" class="stance-button" data-stance="assault">
              <span class="stance-heading">
                <span class="stance-name">Assault</span>
                <span class="stance-state"></span>
              </span>
              <span class="stance-desc"></span>
              <span class="stance-note"></span>
            </button>
            <button type="button" id="stanceSuppressive" class="stance-button" data-stance="suppressive">
              <span class="stance-heading">
                <span class="stance-name">Suppressive</span>
                <span class="stance-state"></span>
              </span>
              <span class="stance-desc"></span>
              <span class="stance-note"></span>
            </button>
          </div>
        </div>
        <div id="battleAttackConfirmBody"></div>
        <button type="button" id="battleAttackConfirmAccept">Attack</button>
        <button type="button" id="battleAttackConfirmCancel">Cancel</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const fakeEngine = {
    getPlayerPlacementsSnapshot() {
      return [
        {
          type: "AT_Gun_50mm" as unknown as ScenarioUnit["type"],
          hex: { q: 0, r: 0 },
          strength: 100,
          experience: 1,
          ammo: 5,
          fuel: 0,
          entrench: 0,
          facing: "NW" as ScenarioUnit["facing"]
        }
      ];
    },
    getUnitCommandState() {
      return {
        suppressionState: "clear",
        suppressorCount: 0
      };
    },
    getTurnSummary() {
      return { phase: "playerTurn", activeFaction: "Player", turnNumber: 1 } as const;
    },
    getHexStackMembers() {
      return [
        {
          unitId: "u_at_1",
          unit: {
            type: "AT_Gun_50mm" as unknown as ScenarioUnit["type"],
            hex: { q: 0, r: 0 },
            strength: 100,
            experience: 1,
            ammo: 5,
            fuel: 0,
            entrench: 0,
            facing: "NW" as ScenarioUnit["facing"]
          },
          faction: "Player"
        }
      ];
    },
    previewAttack(_attacker: Axial, _defender: Axial) {
      const result: AttackResult = {
        accuracy: 22.38705,
        shots: 120,
        damagePerHit: 0.2163,
        expectedHits: 26.86446,
        expectedDamage: 5.810782698,
        expectedSuppression: 5.372892,
        effectiveAP: 10,
        facingArmor: 18,
        accuracyBreakdown: {
          baseRange: 18,
          commanderScalar: 1.05,
          afterCommander: 18.9,
          experienceScalar: 1.03,
          afterExperience: 19.467,
          terrainModifier: 0,
          terrainMultiplier: 1,
          afterTerrain: 22.38705,
          spottedMultiplier: 1,
          finalPreClamp: 22.38705,
          final: 22.38705
        },
        damageBreakdown: {
          baseTableValue: 2,
          experienceScalar: 1.03,
          afterExperience: 2.06,
          commanderScalar: 1.05,
          final: 0.2163
        }
      };

      return {
        attacker: {
          type: "AT_Gun_50mm" as unknown as ScenarioUnit["type"],
          hex: { q: 0, r: 0 },
          strength: 100,
          experience: 1,
          ammo: 6,
          fuel: 0,
          entrench: 0,
          facing: "NW" as ScenarioUnit["facing"]
        },
        defender: {
          type: "Heavy_Tank" as unknown as ScenarioUnit["type"],
          hex: { q: 2, r: 0 },
          strength: 100,
          experience: 0,
          ammo: 6,
          fuel: 35,
          entrench: 0,
          facing: "SE" as ScenarioUnit["facing"]
        },
        result,
        commander: { accBonus: 5, dmgBonus: 5 },
        damageMultiplier: 1,
        suppressionMultiplier: 1,
        finalDamagePerHit: 0.2163,
        finalExpectedDamage: 5.810782698,
        finalExpectedSuppression: 5.372892,
        expectedRetaliation: 0,
        retaliationPossible: false,
        retaliationNote: "No return fire expected."
      };
    }
  } as const;

  const fakeBattleState = {
    hasEngine: () => true,
    ensureGameEngine: () => fakeEngine,
    tryGetGameEngine: () => fakeEngine,
    getIdlePlayerUnitKeys: () => [],
    getCurrentTurnSummary: () => ({ phase: "playerTurn", activeFaction: "Player", turnNumber: 1 }),
    getPrecombatMissionInfo: () => null
  } as unknown as import("../src/state/BattleState").BattleState;

  let screen: BattleScreen;

  await Given("a battle screen with a valid AT-gun attack preview", async () => {
    screen = new BattleScreen(
      {} as never,
      fakeBattleState,
      { getActivePopup: () => null, closePopup: () => {} } as never,
      null,
      null,
      null,
      null,
      null,
      null
    );
    (screen as any).cacheElements();
  });

  await When("the commander opens the attack dialog", async () => {
    (screen as any).promptAttackConfirmation({ q: 0, r: 0 }, { q: 2, r: 0 });
  });

  await Then("the breakdown exposes range-table accuracy, hard attack, and penetration math", async () => {
    const previewText = document.getElementById("battleAttackConfirmBody")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const requiredSnippets = [
      "Weapon Inputs:",
      "Accuracy base 55%",
      "Hard attack 50",
      "AP 10",
      "Range table 18.0%",
      "Hit chance per shot 22.4%",
      "Chance for each shot. The readiness forecast covers the whole volley.",
      "Unit accuracy x1.00 (55/55)",
      "x Signature 1.15 (large)",
      "Hard attack x1.00 (50/50)",
      "Pen x0.10 (AP 10 vs Armor 18, margin -8)"
    ];

    for (const snippet of requiredSnippets) {
      if (!previewText.includes(snippet)) {
        throw new Error(`Expected attack preview to include '${snippet}', received '${previewText}'.`);
      }
    }
  });
});

registerTest("BATTLESCREEN_ATTACK_DETAILS_CAP_DAMAGE_DISPLAY_AT_100_PERCENT", async ({ Given, When, Then }) => {
  let root: HTMLDivElement;
  const overkillEngine = {
    getPlayerPlacementsSnapshot: () => [],
    getUnitCommandState: () => null,
    getTurnSummary: () => ({ phase: "playerTurn", activeFaction: "Player", turnNumber: 1 } as const),
    getHexStackMembers: () => []
  };
  const fakeBattleState = {
    hasEngine: () => true,
    ensureGameEngine: () => overkillEngine,
    tryGetGameEngine: () => overkillEngine,
    getIdlePlayerUnitKeys: () => [],
    getCurrentTurnSummary: () => ({ phase: "playerTurn", activeFaction: "Player", turnNumber: 1 }),
    getPrecombatMissionInfo: () => null
  } as unknown as import("../src/state/BattleState").BattleState;

  let screen: BattleScreen;
  let sections: Array<{ title: string; entries: Array<{ label: string; value: string }> }> = [];

  await Given("a battle screen with an overkill preview and resolution", async () => {
    root = document.createElement("div");
    root.id = "battleScreen";
    document.body.appendChild(root);
    screen = new BattleScreen(
      {} as never,
      fakeBattleState,
      { getActivePopup: () => null, closePopup: () => {} } as never,
      null,
      null,
      null,
      null,
      null,
      null
    );

    const preview = {
      attacker: { type: "Flak_88", strength: 100 },
      defender: { type: "Assault_Gun", strength: 94 },
      result: {
        accuracy: 37,
        shots: 240,
        expectedHits: 88.1,
        effectiveAP: 19,
        facingArmor: 9
      },
      finalExpectedDamage: 468.3,
      finalDamagePerHit: 5.31
    } as unknown as import("../src/game/GameEngine").CombatPreview;

    const resolution = {
      defenderRemainingStrength: 0,
      attackerRemainingStrength: 100,
      retaliationOccurred: false
    } as unknown as import("../src/game/GameEngine").AttackResolution;

    sections = (screen as unknown as {
      buildPlayerAttackDetails: (
        resolution: import("../src/game/GameEngine").AttackResolution,
        preview: import("../src/game/GameEngine").CombatPreview | null,
        meta: { attackerHex: string; defenderHex: string; inflictedDamage: number; retaliationDamage: number }
      ) => Array<{ title: string; entries: Array<{ label: string; value: string }> }>;
    }).buildPlayerAttackDetails(resolution, preview, {
      attackerHex: "10,2",
      defenderHex: "10,4",
      inflictedDamage: 468,
      retaliationDamage: 0
    });
  });

  await When("attack details are composed for the activity panel", async () => {
    // Assertions live in Then.
  });

  await Then("expected and final damage display values stop at 100", async () => {
    const previewSection = sections.find((section) => section.title === "Preview Odds");
    const outcomeSection = sections.find((section) => section.title === "Outcome");
    const expectedDamage = previewSection?.entries.find((entry) => entry.label === "Projected Readiness Loss")?.value;
    const dealtDamage = outcomeSection?.entries.find((entry) => entry.label === "Damage Dealt")?.value;

    if (expectedDamage !== "100%") {
      throw new Error(`Expected exact capped preview damage of 100%, received '${expectedDamage ?? "<missing>"}'.`);
    }
    if (dealtDamage !== "100") {
      throw new Error(`Expected capped dealt damage of 100, received '${dealtDamage ?? "<missing>"}'.`);
    }

    root.remove();
  });
});

registerTest("BATTLESCREEN_ATTACK_DIALOG_USES_RESOLVED_FORMATION_LABEL_AND_DECIMAL_EXPECTED_HITS", async ({ Given, When, Then }) => {
  const root = document.createElement("div");
  root.id = "battleScreen";
  root.innerHTML = `
    <div id="battleAttackConfirm" class="battle-dialog hidden" aria-hidden="true">
      <div class="battle-dialog__surface">
        <div class="attack-stance-selector">
          <button type="button" id="stanceFireAtWill" class="stance-button" data-stance="fireAtWill"></button>
          <button type="button" id="stanceAssault" class="stance-button" data-stance="assault"></button>
          <button type="button" id="stanceSuppressive" class="stance-button" data-stance="suppressive"></button>
        </div>
        <div id="battleAttackConfirmBody"></div>
        <button type="button" id="battleAttackConfirmAccept">Attack</button>
        <button type="button" id="battleAttackConfirmCancel">Cancel</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const fakeAttacker: ScenarioUnit = {
    type: "Light_Tank" as unknown as ScenarioUnit["type"],
    hex: { q: 0, r: 0 },
    strength: 92.5,
    experience: 1,
    ammo: 6,
    fuel: 35,
    entrench: 0,
    facing: "NW" as ScenarioUnit["facing"],
    unitId: "u_tank_1"
  };

  const fakeEngine = {
    getPlayerPlacementsSnapshot: () => [fakeAttacker],
    getUnitCommandState: () => ({ suppressionState: "clear", suppressorCount: 0 }),
    getTurnSummary: () => ({ phase: "playerTurn", activeFaction: "Player", turnNumber: 1 } as const),
    getHexStackMembers: () => ([
      {
        unitId: fakeAttacker.unitId,
        unit: fakeAttacker,
        faction: "Player",
        isAutomated: false
      }
    ]),
    previewAttack: (_attacker: Axial, _defender: Axial) => {
      const result: AttackResult = {
        accuracy: 3.4,
        shots: 19,
        damagePerHit: 2.18,
        expectedHits: 0.6,
        expectedDamage: 1.3,
        expectedSuppression: 0.6,
        effectiveAP: 10,
        facingArmor: 2,
        accuracyBreakdown: {
          baseRange: 15,
          commanderScalar: 1.05,
          afterCommander: 15.8,
          experienceScalar: 1.03,
          afterExperience: 16.2,
          terrainModifier: -40,
          terrainMultiplier: 0.6,
          afterTerrain: 6.9,
          spottedMultiplier: 0.5,
          finalPreClamp: 3.4,
          final: 3.4
        },
        damageBreakdown: {
          baseTableValue: 1.05,
          experienceScalar: 1,
          afterExperience: 1.05,
          commanderScalar: 1,
          final: 2.18
        },
        shotBreakdown: {
          theoreticalProfileShots: 90,
          formationScalar: 1,
          strengthScalar: 0.925,
          posture: "standard",
          postureScalar: 0.24,
          movementScalar: 0.95,
          suppressionState: "clear",
          suppressionScalar: 1,
          finalScalar: 0.21,
          final: 19
        }
      };

      return {
        attacker: fakeAttacker,
        defender: {
          type: "Engineer" as unknown as ScenarioUnit["type"],
          hex: { q: 2, r: 0 },
          strength: 1.88,
          experience: 0,
          ammo: 0,
          fuel: 0,
          entrench: 0,
          facing: "SE" as ScenarioUnit["facing"]
        },
        result,
        commander: { accBonus: 5, dmgBonus: 15 },
        damageMultiplier: 1,
        suppressionMultiplier: 1,
        finalDamagePerHit: 2.18,
        finalExpectedDamage: 0,
        finalExpectedSuppression: 0.6,
        expectedRetaliation: 0,
        retaliationPossible: false,
        retaliationNote: "Target is out of return-fire range."
      };
    }
  } as const;

  const fakeBattleState = {
    hasEngine: () => true,
    ensureGameEngine: () => fakeEngine,
    tryGetGameEngine: () => fakeEngine,
    getIdlePlayerUnitKeys: () => [],
    getCurrentTurnSummary: () => ({ phase: "playerTurn", activeFaction: "Player", turnNumber: 1 }),
    getPrecombatMissionInfo: () => null
  } as unknown as import("../src/state/BattleState").BattleState;

  let screen: BattleScreen;

  await Given("a deployed medium tank company mapped to the Light_Tank tactical type", async () => {
    const deploymentState = ensureDeploymentState();
    deploymentState.reset();
    deploymentState.initialize([{ key: "tank", label: "Medium Tank Company", remaining: 1 }]);

    screen = new BattleScreen(
      {} as never,
      fakeBattleState,
      { getActivePopup: () => null, closePopup: () => {} } as never,
      null,
      null,
      null,
      null,
      null,
      null
    );
    (screen as any).cacheElements();
  });

  await When("the attack confirmation dialog is opened for that unit", async () => {
    (screen as any).promptAttackConfirmation({ q: 0, r: 0 }, { q: 2, r: 0 }, { attackerUnitId: "u_tank_1" });
  });

  await Then("the attacker card uses the resolved formation label and expected hits keep decimal precision", async () => {
    const previewText = document.getElementById("battleAttackConfirmBody")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (!previewText.includes("Your Medium Tank Company")) {
      throw new Error(`Expected attacker label to use deployment label, received '${previewText}'.`);
    }
    if (!previewText.includes("Expected Hits 0.60 impacts")) {
      throw new Error(`Expected decimal expected-hits display, received '${previewText}'.`);
    }
  });
});
