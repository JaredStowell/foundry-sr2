import { SR2EntitySheet } from "./entity-sheet.js";
import { SR2_SPIRIT_TYPES, sr2ControllerView, sr2OpenLinkedActor } from "./connections.js";

export class SR2SpiritSheet extends SR2EntitySheet {
  get template() {
    return "systems/shadowrun2e/templates/actor/spirit-sheet.html";
  }

  getData() {
    const context = super.getData();
    const isCritter = this.actor.type === "critter";
    context.controller = sr2ControllerView(this.actor);
    context.spiritTypes = SR2_SPIRIT_TYPES;
    context.customType =
      context.system.spiritType && !Object.hasOwn(SR2_SPIRIT_TYPES, context.system.spiritType);
    context.spiritTypeIcon = this._getSpiritTypeIcon(context.system.spiritType);

    // Services remaining display
    context.servicesRemaining = Math.max(0, Number(context.system.services) || 0);
    context.isCritter = isCritter;
    context.entityLabel = isCritter ? "Critter" : "Spirit";
    context.entityTypeLabel = isCritter ? "Critter Type" : "Spirit Type";
    context.namePlaceholder = isCritter ? "Critter Name" : "Spirit Name";
    context.controllerLabel = isCritter ? "Handler" : "Summoner";
    context.damageLabel = isCritter ? "Condition" : "Spirit Damage";
    context.powersLabel = isCritter ? "Abilities" : "Powers";
    context.descriptionLabel = isCritter ? "Critter Description" : "Spirit Description";
    context.showSpiritControls = !isCritter;
    return context;
  }

  _getSpiritTypeIcon(spiritType) {
    const icons = {
      elemental: "fas fa-fire",
      nature: "fas fa-leaf",
      city: "fas fa-city",
      hearth: "fas fa-home",
      ancestor: "fas fa-ghost",
      task: "fas fa-cog",
      guidance: "fas fa-compass",
      plant: "fas fa-seedling",
      beast: "fas fa-paw",
      water: "fas fa-water",
      air: "fas fa-wind",
      earth: "fas fa-mountain",
      fire: "fas fa-fire-flame-curved",
      man: "fas fa-user",
      toxic: "fas fa-skull-crossbones",
    };
    return icons[spiritType?.toLowerCase()] || "fas fa-ghost";
  }

  activateListeners(html) {
    super.activateListeners(html);
    html.find(".open-leader").on("click", sr2OpenLinkedActor);
    if (!this.isEditable || this.actor.type !== "spirit") return;
    html.find(".use-service").on("click", this._onUseService.bind(this));
    html.find(".add-service").on("click", this._onAddService.bind(this));
  }

  _onUseService(event) {
    event.preventDefault();
    return this._changeCounter("system.services", "Spirit services", (current) => {
      if (current > 0) return current - 1;
      ui.notifications.warn("No remaining services.");
      return current;
    });
  }

  _onAddService(event) {
    event.preventDefault();
    return this._changeCounter("system.services", "Spirit services", (current) => {
      if (current < 20) return current + 1;
      ui.notifications.warn("The service counter is full.");
      return current;
    });
  }
}
