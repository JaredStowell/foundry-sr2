import { sr2CreateOwnedItem, sr2DeleteOwnedItem, sr2IsOwnItemDrop } from "./inventory.js";
import {
  sr2CreateDirtyFieldState,
  sr2MarkDirtyField,
  sr2PrepareSheetSubmit,
  sr2TrackFormEdits,
} from "./actor-sheet-save-helpers.js";
import { sr2QueueActorEdit, sr2SaveSheetFields } from "./document-writes.js";
import { sr2AcceptDeckChange, sr2DeckChangeError } from "../rules/deck-limits.js";
import { sr2SaveProgram } from "./deck-actions.js";
import { sr2RepairDamage } from "./repairs.js";
import {
  SR2_PERSONA_PROGRAMS,
  sr2PersonaPatch,
  sr2ProgramMemorySize,
} from "../rules/matrix-rigging.js";

/**
 * Extend the basic ActorSheet with Cyberdeck specific functionality
 */
export class SR2CyberdeckSheet extends ActorSheet {
  _dirtyFields = sr2CreateDirtyFieldState();

  _getSubmitData(updateData = {}) {
    for (const path of Object.keys(updateData)) sr2MarkDirtyField(this._dirtyFields, path);
    return super._getSubmitData(updateData);
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["shadowrun2e", "sheet", "actor", "cyberdeck"],
      width: 960,
      height: 720,
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "main" }],
    });
  }

  /** @override */
  get template() {
    return "systems/shadowrun2e/templates/actor/cyberdeck-sheet.html";
  }

  /** @override */
  getData() {
    const context = super.getData();
    const actorData = this.actor.toObject(false);

    context.system = actorData.system;
    context.flags = actorData.flags;

    // Prepare cyberdeck data
    this._prepareCyberdeckData(context);

    return context;
  }

  /**
   * Organize and classify Items for Cyberdeck sheets.
   */
  _prepareCyberdeckData(context) {
    const programs = [];

    for (let i of context.items) {
      i.img = i.img || "icons/svg/item-bag.svg";

      if (i.type === "program") {
        programs.push(i);
      }
    }

    context.programs = programs;

    for (const program of programs) {
      program.system.calculatedSize = sr2ProgramMemorySize(program.system);
    }
    context.memoryUsed = context.system.memory.used;
    context.storageUsed = context.system.storage.used;

    // Calculate available memory and storage
    context.memoryAvailable = context.system.memory.total - context.memoryUsed;
    context.storageAvailable = context.system.storage.total - context.storageUsed;

    // Persona programs (Body/Evasion/Masking/Sensors) are allocated under a cap of MPCP * 3.
    const mpcp = Math.max(1, parseInt(context.system?.persona, 10) || 1);
    const maxTotal = mpcp * 3;
    const personaPrograms =
      context.system?.personaPrograms && typeof context.system.personaPrograms === "object"
        ? context.system.personaPrograms
        : { body: 0, evasion: 0, masking: 0, sensors: 0 };
    context.system.personaPrograms = personaPrograms;
    const keys = SR2_PERSONA_PROGRAMS;
    let total = 0;
    for (const key of keys) {
      const value = Math.max(0, parseInt(personaPrograms?.[key], 10) || 0);
      total += value;
    }
    context.personaProgramMax = maxTotal;
    context.personaProgramTotal = total;
    context.personaProgramRemaining = Math.max(0, maxTotal - total);
    context.personaProgramOver =
      total > maxTotal || keys.some((key) => !(personaPrograms[key] >= 1));
    context.invalidMpcp = mpcp < 2;
    context.overCapacity = context.memoryAvailable < 0 || context.storageAvailable < 0;
  }

  /** @override */
  activateListeners(html) {
    if (this.isEditable) sr2TrackFormEdits(html, this._dirtyFields);
    super.activateListeners(html);

    // Everything below here is only needed if the sheet is editable
    if (!this.isEditable) return;

    // Add Program
    html.find(".item-create").click(this._onItemCreate.bind(this));

    // Delete Program
    html.find(".item-delete").click((event) => sr2DeleteOwnedItem(this.actor, event));

    // Toggle program loaded/active status
    html.find(".program-toggle").click(this._onProgramToggle.bind(this));

    // Browse programs
    html.find(".browse-items").click(this._onBrowsePrograms.bind(this));

    // Repair damage
    html.find(".repair-damage").click(this._onRepairDamage.bind(this));
  }

  /** @override */
  async _updateObject(event, formData) {
    const { actorUpdates, itemUpdates, acknowledge, hasEdits } = sr2PrepareSheetSubmit(
      this._dirtyFields,
      event,
      formData,
    );
    if (!hasEdits) return true;
    return sr2QueueActorEdit(this.actor, async () => {
      let confirmed = true;
      for (const [id, edits] of Object.entries(itemUpdates)) {
        const program = this.actor.items.get(id);
        if (await sr2SaveProgram(this.actor, program, edits)) acknowledge(id);
        else confirmed = false;
      }
      const { patch, clamped, error } = sr2PersonaPatch(this.actor.system, actorUpdates);
      if (!sr2AcceptDeckChange(error || sr2DeckChangeError(this.actor, { patch }))) return false;
      if (await sr2SaveSheetFields(this.actor, this.actor, patch)) {
        acknowledge();
        if (clamped) {
          ui.notifications.warn(
            "Persona ratings require at least 1 each and at most 3 × MPCP in total.",
          );
          // A clamped value can be identical to the saved value. Foundry will
          // otherwise skip the render and leave the rejected input visible.
          this.render(false);
        }
      } else confirmed = false;
      return confirmed;
    });
  }

  /**
   * Handle creating a new program
   */
  _onItemCreate(event) {
    return sr2CreateOwnedItem(this, event);
  }

  /** @override */
  async _onDrop(event) {
    if (sr2IsOwnItemDrop(this.actor, event)) return false;
    return super._onDrop(event);
  }

  /**
   * Handle toggling program loaded/active status
   */
  async _onProgramToggle(event) {
    event.preventDefault();
    const element = event.currentTarget;
    const programId = element.dataset.programId;
    const toggleType = element.dataset.toggle;
    return sr2QueueActorEdit(this.actor, async () => {
      const program = this.actor.items.get(programId);
      if (!program || program.type !== "program") return;
      const patch = {};
      if (toggleType === "loaded") {
        patch["system.isLoaded"] = !program.system.isLoaded;
        if (program.system.isLoaded) patch["system.isActive"] = false;
      } else if (toggleType === "active") {
        if (!program.system.isLoaded) {
          ui.notifications.warn("Program must be loaded before it can be activated.");
          return;
        }
        patch["system.isActive"] = !program.system.isActive;
      } else return;

      if (await sr2SaveProgram(this.actor, program, patch)) this.render(false);
    });
  }

  /**
   * Handle browsing programs and VR programs
   */
  async _onBrowsePrograms(event) {
    event.preventDefault();
    const programType = event.currentTarget.dataset.type;

    // Import the item browser dynamically
    const { SR2ItemBrowser } = await import("/systems/shadowrun2e/scripts/item-browser.js");

    const browserType = programType === "vrprogram" ? "vrprogram" : "program";
    const browser = new SR2ItemBrowser(this.actor, browserType, {});
    browser.render(true);
  }

  /**
   * Handle repairing icon damage
   */
  async _onRepairDamage(event) {
    event.preventDefault();
    return sr2RepairDamage(
      this.actor,
      "system.damage.icon.value",
      event.currentTarget.dataset.amount,
    );
  }
}
