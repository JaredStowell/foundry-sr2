import { sr2CreateOwnedItem, sr2DeleteOwnedItem, sr2IsOwnItemDrop } from "./inventory.js";
import {
  sr2CreateDirtyFieldState,
  sr2MarkDirtyField,
  sr2PrepareSheetSubmit,
  sr2TrackFormEdits,
} from "./actor-sheet-save-helpers.js";
import { sr2RepairDamage } from "./repairs.js";
import { sr2QueueActorEdit, sr2SaveSheetFields } from "./document-writes.js";

/**
 * Extend the basic ActorSheet with Vehicle specific functionality
 */
export class SR2VehicleSheet extends ActorSheet {
  _dirtyFields = sr2CreateDirtyFieldState();

  _getSubmitData(updateData = {}) {
    for (const path of Object.keys(updateData)) sr2MarkDirtyField(this._dirtyFields, path);
    return super._getSubmitData(updateData);
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["shadowrun2e", "sheet", "actor", "vehicle"],
      width: 980,
      height: 720,
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "main" }],
    });
  }

  /** @override */
  get template() {
    return "systems/shadowrun2e/templates/actor/vehicle-sheet.html";
  }

  /** @override */
  getData() {
    const context = super.getData();
    const actorData = this.actor.toObject(false);

    context.system = actorData.system;
    context.flags = actorData.flags;

    // Prepare vehicle data
    this._prepareVehicleData(context);

    return context;
  }

  /**
   * Organize and classify Items for Vehicle sheets.
   */
  _prepareVehicleData(context) {
    const gear = [];
    const weapons = [];
    const modifications = [];

    for (let i of context.items) {
      i.img = i.img || "icons/svg/item-bag.svg";

      if (i.type === "weapon") {
        weapons.push(i);
      } else if (i.type === "gear") {
        const category = String(i.system?.category || "").toLowerCase();
        if (
          category === "vehicle modification" ||
          category === "modification" ||
          i.name.toLowerCase().includes("modification") ||
          i.name.toLowerCase().includes("upgrade") ||
          i.name.toLowerCase().includes("enhancement")
        ) {
          modifications.push(i);
        } else {
          gear.push(i);
        }
      } else {
        gear.push(i);
      }
    }

    context.gear = gear;
    context.weapons = weapons;
    context.modifications = modifications;

    // Calculate total weight
    context.totalWeight = context.items.reduce((total, item) => {
      return total + (item.system.weight || 0) * (item.system.quantity || 1);
    }, 0);

    // Determine vehicle type icon
    context.vehicleTypeIcon = this._getVehicleTypeIcon(context.system.vehicleType);
  }

  /**
   * Get appropriate icon for vehicle type
   */
  _getVehicleTypeIcon(vehicleType) {
    const icons = {
      ground: "fas fa-car",
      air: "fas fa-plane",
      water: "fas fa-ship",
      drone: "fas fa-robot",
    };
    return icons[vehicleType] || "fas fa-car";
  }

  /** @override */
  activateListeners(html) {
    if (this.isEditable) sr2TrackFormEdits(html, this._dirtyFields);
    super.activateListeners(html);

    // Everything below here is only needed if the sheet is editable
    if (!this.isEditable) return;

    // Add Item
    html.find(".item-create").click(this._onItemCreate.bind(this));

    // Open owned item sheets by clicking the displayed item name or double-clicking a row.
    const openItemSheetFromRow = (rowElement) => {
      const itemId = rowElement?.getAttribute("data-item-id") || rowElement?.dataset?.itemId;
      if (!itemId) return;

      const item = this.actor.items.get(itemId);
      if (!item?.sheet) return;

      try {
        item.sheet.render(true);
      } catch (err) {
        try {
          item.sheet.render({ force: true });
        } catch (err2) {
          console.error("SR2E | Failed to open vehicle item sheet", { itemId, err, err2 });
          ui.notifications.error("Failed to open item sheet. Check console for details.");
        }
      }
    };

    html.find(".item-row .sr2-sheet-item-name span").click((ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openItemSheetFromRow(ev.currentTarget?.closest?.(".item-row"));
    });

    html.find(".item-row").dblclick((ev) => {
      ev.preventDefault();
      ev.stopPropagation();

      const tag = String(ev.target?.tagName || "").toLowerCase();
      if (["input", "select", "textarea", "button", "a", "label"].includes(tag)) return;
      if (ev.target?.closest?.(".sr2-sheet-actions")) return;

      openItemSheetFromRow(ev.currentTarget);
    });

    // Delete Item
    html.find(".item-delete").click((event) => sr2DeleteOwnedItem(this.actor, event));

    // Repair damage
    html.find(".repair-damage").click(this._onRepairDamage.bind(this));

    // Vehicle type change
    html.find('select[name="system.vehicleType"]').change(this._onVehicleTypeChange.bind(this));
  }

  /**
   * Handle creating a new item
   */
  _onItemCreate(event) {
    return sr2CreateOwnedItem(this, event);
  }

  /** @override */
  async _onDrop(event) {
    if (sr2IsOwnItemDrop(this.actor, event)) return false;
    return super._onDrop(event);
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
      for (const [id, patch] of Object.entries(itemUpdates)) {
        for (const [path, value] of Object.entries(patch)) {
          if (path.startsWith("system.")) patch[path] = this._coerceItemFieldValue(path, value);
        }
        if (await sr2SaveSheetFields(this.actor, this.actor.items.get(id), patch)) acknowledge(id);
        else confirmed = false;
      }
      if (await sr2SaveSheetFields(this.actor, this.actor, actorUpdates)) acknowledge();
      else confirmed = false;
      return confirmed;
    });
  }

  _coerceItemFieldValue(path, value) {
    const numericFields = new Set([
      "system.ammo.current",
      "system.ammo.max",
      "system.price",
      "system.quantity",
      "system.rating",
      "system.weight",
    ]);

    if (!numericFields.has(path)) return value;

    const parsed = path === "system.weight" ? parseFloat(value) : parseInt(value, 10);
    if (!Number.isFinite(parsed)) return path === "system.quantity" ? 1 : 0;
    if (path === "system.quantity") return Math.max(1, parsed);
    return Math.max(0, parsed);
  }

  /**
   * Handle repairing vehicle damage
   */
  async _onRepairDamage(event) {
    event.preventDefault();
    return sr2RepairDamage(this.actor, "system.health.value", event.currentTarget.dataset.amount);
  }

  /**
   * Handle vehicle type change
   */
  async _onVehicleTypeChange(event) {
    event.preventDefault();
    this.render(false);
  }
}
