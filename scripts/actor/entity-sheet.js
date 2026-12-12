import {
  sr2CreateDirtyFieldState,
  sr2MarkDirtyField,
  sr2PrepareSheetSubmit,
  sr2TrackFormEdits,
} from "./actor-sheet-save-helpers.js";
import { sr2QueueActorEdit, sr2SaveSheetFields, sr2WriteValues } from "./document-writes.js";
import { sr2GetInitiativeTerms } from "../rules/initiative.js";
import { sr2ValidateConnection } from "./connections.js";

// Spirits, critters and IC use a single condition track and small actor-only
// forms. Never submit the rest of an old window with a name or notes edit.
export class SR2EntitySheet extends ActorSheet {
  _dirtyFields = sr2CreateDirtyFieldState();

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["shadowrun2e", "sheet", "actor", "spirit"],
      width: 920,
      height: 680,
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "main" }],
    });
  }

  getData() {
    const context = super.getData();
    const { system, flags } = this.actor.toObject(false);
    return {
      ...context,
      system,
      flags,
      initiative: sr2GetInitiativeTerms(this.actor).compactFormula,
    };
  }

  activateListeners(html) {
    if (this.isEditable) sr2TrackFormEdits(html, this._dirtyFields);
    super.activateListeners(html);
    if (!this.isEditable) return;
    html.find(".heal-damage").on("click", this._onHealDamage.bind(this));
  }

  _getSubmitData(updateData = {}) {
    for (const path of Object.keys(updateData)) sr2MarkDirtyField(this._dirtyFields, path);
    return super._getSubmitData(updateData);
  }

  async _updateObject(event, formData) {
    const {
      actorUpdates: patch,
      acknowledge,
      hasEdits,
    } = sr2PrepareSheetSubmit(this._dirtyFields, event, formData);
    if (!hasEdits) return true;
    return sr2QueueActorEdit(this.actor, async () => {
      if (!sr2ValidateConnection(this.actor, patch)) return false;
      for (const [key, value] of Object.entries(patch)) {
        if (!key.startsWith("system.")) continue;
        const live = foundry.utils.getProperty(this.actor, key);
        if (typeof live !== "number" && key !== "system.services" && key !== "system.health.value")
          continue;
        const definition = foundry.utils.getProperty(
          this.actor,
          key.slice(0, key.lastIndexOf(".")),
        );
        const min = definition?.min ?? 0;
        const max = key === "system.services" ? 20 : (definition?.max ?? Number.MAX_SAFE_INTEGER);
        const number = Number(value);
        if (
          value == null ||
          String(value).trim() === "" ||
          !Number.isSafeInteger(number) ||
          number < min ||
          number > max
        ) {
          ui.notifications.warn("Enter a whole number within the field limits.");
          return false;
        }
        patch[key] = number;
      }
      if (!(await sr2SaveSheetFields(this.actor, this.actor, patch))) return false;
      acknowledge();
      return true;
    });
  }

  async _changeCounter(path, label, build) {
    return sr2QueueActorEdit(this.actor, async () => {
      const current = Number(foundry.utils.getProperty(this.actor, path)) || 0;
      const next = build(current);
      if (next === current) return false;
      try {
        if (await sr2WriteValues(this.actor, { [path]: next }, label)) {
          ui.notifications.info(`${label}. ${current} → ${next}.`);
          return true;
        }
      } catch (error) {
        console.warn("SR2E | Counter update failed", error);
      }
      ui.notifications.error(`${label} was not confirmed. Check the sheet before trying again.`);
      return false;
    });
  }

  _onHealDamage(event) {
    event.preventDefault();
    const all = event.currentTarget.dataset.amount === "all";
    return this._changeCounter("system.health.value", "Damage", (current) =>
      all ? 0 : Math.max(0, current - 1),
    );
  }
}
