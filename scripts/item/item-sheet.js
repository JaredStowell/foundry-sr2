/**
 * Extend the basic ItemSheet with Shadowrun 2E specific functionality
 */
import {
  sr2HasCreationLimits,
  sr2ParseFocusName,
  sr2ReadSkillRatings,
  sr2SkillAllocationPatch,
} from "../sr2-rules.js";
import {
  sr2CreateDirtyFieldState,
  sr2MarkDirtyField,
  sr2PrepareSheetSubmit,
  sr2TrackFormEdits,
} from "../actor/actor-sheet-save-helpers.js";
import { sr2QueueActorEdit, sr2SaveSheetFields } from "../actor/document-writes.js";
import { sr2SaveProgram } from "../actor/deck-actions.js";
import { sr2ProgramMemorySize } from "../rules/matrix-rigging.js";

export class SR2ItemSheet extends ItemSheet {
  _dirtyFields = sr2CreateDirtyFieldState();

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["shadowrun2e", "sheet", "item"],
      width: 520,
      height: 480,
      tabs: [
        { navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "description" },
      ],
    });
  }

  /** @override */
  get template() {
    // Use the same template for all item types
    return "systems/shadowrun2e/templates/item/item-sheet.html";
  }

  /** @override */
  async getData() {
    const context = await super.getData();
    const item = this.item ?? this.object;
    const itemData = item?.toObject ? item.toObject(false) : {};

    context.rollData = {};
    let actor = item?.parent ?? this.object?.parent ?? null;
    if (actor) {
      context.rollData = actor.getRollData();

      // For weapons, get available skills for linking
      if (itemData.type === "weapon") {
        context.availableSkills = actor.items.filter((i) => i.type === "skill");
      }
    }

    const focusLabels = {
      "specific spell focus": "Specific Spell Focus",
      "spell type focus": "Spell Category Focus",
      "spirit focus": "Spirit Focus",
      "power focus": "Power Focus",
      "weapon focus": "Weapon Focus",
      "spell lock": "Spell Lock",
    };

    const focus = itemData.type === "gear" ? sr2ParseFocusName(itemData.name) : null;
    context.focusInfo = focus
      ? {
          isFocus: true,
          kind: focus.kind,
          label: focusLabels[focus.kind] || focus.name,
          rating: focus.rating || 0,
          isSpecificSpellFocus: focus.kind === "specific spell focus",
          isSpellTypeFocus: focus.kind === "spell type focus",
          isSpiritFocus: focus.kind === "spirit focus",
        }
      : { isFocus: false };

    context.availableSpells = [];
    if (actor && context.focusInfo.isSpecificSpellFocus) {
      context.availableSpells = actor.items
        .filter((i) => i.type === "spell")
        .map((s) => ({ id: s.id, name: s.name }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }

    context.spellClassOptions = [
      { value: "C", label: "Combat" },
      { value: "D", label: "Detection" },
      { value: "H", label: "Health" },
      { value: "I", label: "Illusion" },
      { value: "M", label: "Manipulation" },
    ];

    context.system = itemData.system;
    context.flags = itemData.flags;
    if (itemData.type === "program")
      context.system.memorySize = sr2ProgramMemorySize(context.system);
    if (itemData.type === "skill") {
      context.skillRatings = sr2ReadSkillRatings(context.system);
      context.allocationMax = sr2HasCreationLimits(actor?.system) ? 6 : 99;
    }

    return context;
  }

  /** @override */
  activateListeners(html) {
    if (this.isEditable) sr2TrackFormEdits(html, this._dirtyFields);
    super.activateListeners(html);
  }

  _getSubmitData(updateData = {}) {
    for (const path of Object.keys(updateData)) sr2MarkDirtyField(this._dirtyFields, path);
    return super._getSubmitData(updateData);
  }

  async _updateObject(event, formData) {
    const { actorUpdates: patch, acknowledge, hasEdits } = sr2PrepareSheetSubmit(
      this._dirtyFields,
      event,
      formData,
    );
    if (!hasEdits) return true;
    const item = this.item ?? this.object;
    const owner = item.parent ?? item;
    return sr2QueueActorEdit(owner, async () => {
      if (item.type === "skill" && Object.hasOwn(patch, "system.allocatedRating")) {
        const requested = patch["system.allocatedRating"];
        delete patch["system.allocatedRating"];
        Object.assign(
          patch,
          sr2SkillAllocationPatch(
            item.system,
            requested,
            sr2HasCreationLimits(item.parent?.system),
          ),
        );
      }
      const saved =
        item.type === "program"
          ? await sr2SaveProgram(owner, item, patch)
          : await sr2SaveSheetFields(owner, item, patch);
      if (saved) acknowledge();
      return saved;
    });
  }
}
