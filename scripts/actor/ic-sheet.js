import { SR2EntitySheet } from "./entity-sheet.js";

export class SR2ICSheet extends SR2EntitySheet {
  static get defaultOptions() {
    const options = super.defaultOptions;
    return { ...options, classes: [...options.classes, "ic"] };
  }

  get template() {
    return "systems/shadowrun2e/templates/actor/ic-sheet.html";
  }

  getData() {
    return { ...super.getData(), namePlaceholder: "IC Name" };
  }
}
