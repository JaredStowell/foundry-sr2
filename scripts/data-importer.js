/**
 * Data Importer for Shadowrun 2E
 * Loads items from JSON files into Foundry compendiums
 */
import {
  sr2InferCombatSpellDamageLevelFromName,
  sr2InferFocusBondCostForGearItem,
} from "./sr2-rules.js";
import { sr2BuildAugmentationSystemData } from "./rules/augmentation-effects.js";
import { sr2LogDebug } from "./utils/logger.js";
import { sr2BuildDeckActor, sr2BuildVehicleActor } from "./import-assets.js";

export class SR2DataImporter {
  /**
   * Import all data from JSON files into compendiums
   */
  static async importAllData() {
    sr2LogDebug("Starting data import");

    try {
      await this.importCyberware();
      await this.importBioware();
      await this.importSpells();
      await this.importAdeptPowers();
      await this.importSkills();
      await this.importCyberdecks();
      await this.importVehicles();
      await this.importDrones();
      await this.importPrograms();
      await this.importVRPrograms();
      await this.importGear();
      await this.importTotems();

      sr2LogDebug("Data import completed successfully");
      ui.notifications.info("Shadowrun 2E data imported successfully!");
    } catch (error) {
      console.error("SR2E | Data import failed:", error);
      throw error;
    }
  }

  static async _replaceCompendiumDocuments(pack, documents, documentType = "Item") {
    if (!pack || !documents?.length || documents.some((doc) => !doc.name?.trim())) {
      throw new Error("Missing pack or invalid source data. Existing entries were kept.");
    }
    const DocumentClass = documentType === "Actor" ? Actor : Item;
    const options = { pack: pack.collection };
    const wasLocked = Boolean(pack.locked);
    if (wasLocked) await pack.configure({ locked: false });
    try {
      const existing = await pack.getDocuments();
      const oldIds = new Set(existing.map((doc) => doc.id).filter(Boolean));
      // Stage new records before removing anything. If creation fails, the
      // original catalog remains available even when a hook canceled some rows.
      const created = await DocumentClass.createDocuments(documents, options);
      const staged = new Set(
        (created ?? []).map((doc) => doc?.id).filter((id) => id && !oldIds.has(id)),
      );
      if (staged.size !== documents.length) {
        if (staged.size) await DocumentClass.deleteDocuments([...staged], options);
        throw new Error("Incomplete replacement. Original entries retained.");
      }
      if (oldIds.size) {
        const removed = await DocumentClass.deleteDocuments([...oldIds], options);
        if (removed?.length !== oldIds.size)
          throw new Error("Check the pack for duplicate records.");
      }
    } finally {
      if (wasLocked) await pack.configure({ locked: true });
    }
  }

  /**
   * Import cyberware from JSON
   */
  static async importCyberware() {
    const pack = game.packs.get("shadowrun2e.cyberware");
    if (!pack) throw new Error("SR2E | Cyberware compendium not found");

    sr2LogDebug("Importing cyberware...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/cyberware.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      for (const [category, categoryItems] of Object.entries(data)) {
        for (const item of categoryItems) {
          const itemData = {
            name: item.Name.trim(),
            type: "cyberware",
            img: "systems/shadowrun2e/icons/cyberware.svg",
            system: {
              ...sr2BuildAugmentationSystemData({
                type: "cyberware",
                name: item.Name,
                category,
                bookPage: item.BookPage,
                cost: item.Cost,
                streetIndex: item.StreetIndex,
                essence: item.EssCost,
                mods: item.Mods,
                installed: false,
              }),
              quantity: 1,
              weight: 0,
            },
          };
          items.push(itemData);
        }
      }

      sr2LogDebug(`About to create ${items.length} cyberware items`);
      sr2LogDebug("Sample item data:", items[0]);

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(`Successfully created ${items.length} cyberware items`);
    } catch (error) {
      throw new Error("Failed to import cyberware", { cause: error });
    }
  }

  /**
   * Import bioware from JSON
   */
  static async importBioware() {
    const pack = game.packs.get("shadowrun2e.bioware");
    if (!pack) throw new Error("SR2E | Bioware compendium not found");

    sr2LogDebug("Importing bioware...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/bioware.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      for (const [category, categoryItems] of Object.entries(data)) {
        for (const item of categoryItems) {
          const itemData = {
            name: item.Name.trim(),
            type: "bioware",
            img: "systems/shadowrun2e/icons/bioware.svg",
            system: {
              ...sr2BuildAugmentationSystemData({
                type: "bioware",
                name: item.Name,
                category,
                bookPage: item.BookPage,
                cost: item.Cost,
                streetIndex: item.StreetIndex,
                bioIndex: item.BioIndex,
                mods: item.Mods,
                installed: false,
              }),
              quantity: 1,
              weight: 0,
            },
          };
          items.push(itemData);
        }
      }

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(`Imported ${items.length} bioware items`);
    } catch (error) {
      throw new Error("Failed to import bioware", { cause: error });
    }
  }

  /**
   * Import spells from JSON
   */
  static async importSpells() {
    const pack = game.packs.get("shadowrun2e.spells");
    if (!pack) throw new Error("SR2E | Spells compendium not found");

    sr2LogDebug("Importing spells...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/spells.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      for (const spell of data) {
        const itemData = {
          name: spell.Name.trim(),
          type: "spell",
          img: "systems/shadowrun2e/icons/spell.svg",
          system: {
            description: `Source: ${spell.BookPage}`,
            drain: spell.Drain,
            type: spell.Type,
            duration: spell.Duration,
            class: spell.Class,
            force: 1,
            category: spell.Class.toLowerCase(),
            range: String(spell.Range || "").trim() || "LOS",
            target: String(spell.Target || "").trim(),
            damage:
              spell.Damage || sr2InferCombatSpellDamageLevelFromName(spell.Name, { fallback: "M" }),
            quantity: 1,
            weight: 0,
            price: 0,
          },
        };
        items.push(itemData);
      }

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(`Imported ${items.length} spells`);
    } catch (error) {
      throw new Error("Failed to import spells", { cause: error });
    }
  }

  /**
   * Import adept powers from JSON
   */
  static async importAdeptPowers() {
    const pack = game.packs.get("shadowrun2e.adeptpowers");
    if (!pack) throw new Error("SR2E | Adept Powers compendium not found");

    sr2LogDebug("Importing adept powers...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/AdeptPowers.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      for (const power of data) {
        const itemData = {
          name: power.Name.trim(),
          type: "adeptpower",
          img: "systems/shadowrun2e/icons/adeptpower.svg",
          system: {
            description: `Source: ${power.BookPage}\n${power.Notes}`,
            cost: power.Cost,
            hasLevels: power.HasLevels,
            currentLevel: 1,
            maxLevel: 6,
            mods: power.Mods || "",
            notes: power.Notes || "",
            bookPage: power.BookPage,
            quantity: 1,
            weight: 0,
            price: 0,
          },
        };
        items.push(itemData);
      }

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(`Imported ${items.length} adept powers`);
    } catch (error) {
      throw new Error("Failed to import adept powers", { cause: error });
    }
  }

  /**
   * Import base skills as reference items
   */
  static async importSkills() {
    const pack = game.packs.get("shadowrun2e.skills");
    if (!pack) throw new Error("SR2E | Skills compendium not found");

    sr2LogDebug("Importing skills...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/skills.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      for (const [skillName, skillData] of Object.entries(data)) {
        // Create base skill
        const itemData = {
          name: skillData.name,
          type: "skill",
          img: "systems/shadowrun2e/icons/skill.svg",
          system: {
            description: `Base Skill: ${skillData.name}\nConcentrations: ${skillData.Concentrations.map((c) => c.name).join(", ")}`,
            baseSkill: skillData.name,
            concentration: "",
            specialization: "",
            rating: 0,
            attribute: "body",
            category: "active",
            requiresConcentration: skillData.requiresConcentration || false,
            quantity: 1,
            weight: 0,
            price: 0,
          },
        };
        items.push(itemData);

        // Create concentration variants if they exist
        if (skillData.Concentrations && skillData.Concentrations.length > 0) {
          for (const concentration of skillData.Concentrations) {
            const concItemData = {
              name: `${skillData.name} (${concentration.name})`,
              type: "skill",
              img: "systems/shadowrun2e/icons/skill.svg",
              system: {
                description: `${skillData.name} → ${concentration.name}\nSpecializations: ${concentration.Specializations.join(", ")}`,
                baseSkill: skillData.name,
                concentration: concentration.name,
                specialization: "",
                rating: 0,
                attribute: "body",
                category: "active",
                requiresConcentration: skillData.requiresConcentration || false,
                quantity: 1,
                weight: 0,
                price: 0,
              },
            };
            items.push(concItemData);
          }
        }
      }

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(`Imported ${items.length} skill items`);
    } catch (error) {
      throw new Error("Failed to import skills", { cause: error });
    }
  }

  /**
   * Import cyberdecks from JSON as actors
   */
  static async importCyberdecks() {
    const pack = game.packs.get("shadowrun2e.cyberdecks");
    if (!pack) throw new Error("SR2E | Cyberdecks compendium not found");

    sr2LogDebug("Importing cyberdecks...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/cyberdeck.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const actors = [];

      for (const deck of data) actors.push(sr2BuildDeckActor(deck));

      await this._replaceCompendiumDocuments(pack, actors, "Actor");
      sr2LogDebug(`Imported ${actors.length} cyberdeck actors`);
    } catch (error) {
      throw new Error("Failed to import cyberdecks", { cause: error });
    }
  }

  /**
   * Import vehicles from JSON as actors
   */
  static async importVehicles() {
    const pack = game.packs.get("shadowrun2e.vehicles");
    if (!pack) throw new Error("SR2E | Vehicles compendium not found");

    sr2LogDebug("Importing vehicles...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/vehicles.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const actors = [];

      for (const vehicle of data) actors.push(sr2BuildVehicleActor(vehicle));

      await this._replaceCompendiumDocuments(pack, actors, "Actor");
      sr2LogDebug(`Imported ${actors.length} vehicle actors`);
    } catch (error) {
      throw new Error("Failed to import vehicles", { cause: error });
    }
  }

  /**
   * Import drones from JSON as actors
   */
  static async importDrones() {
    const pack = game.packs.get("shadowrun2e.drones");
    if (!pack) throw new Error("SR2E | Drones compendium not found");

    sr2LogDebug("Importing drones...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/drones.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const actors = [];

      for (const drone of data) actors.push(sr2BuildVehicleActor(drone, true));

      await this._replaceCompendiumDocuments(pack, actors, "Actor");
      sr2LogDebug(`Imported ${actors.length} drone actors`);
    } catch (error) {
      throw new Error("Failed to import drones", { cause: error });
    }
  }

  /**
   * Import programs from JSON as items
   */
  static async importPrograms() {
    const pack = game.packs.get("shadowrun2e.programs");
    if (!pack) throw new Error("SR2E | Programs compendium not found");

    sr2LogDebug("Importing programs...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/programs.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      for (const program of data) {
        const itemData = {
          name: program.Name.trim(),
          type: "program",
          img: "icons/svg/item-bag.svg",
          system: {
            description: `Standard Program\nSize Multiplier: ${program.Multiplyer}`,
            rating: 1,
            type: "utility",
            multiplier: program.Multiplyer,
            memorySize: program.Multiplyer, // Rating 1 * Rating 1 * Multiplier
            loadTime: 1,
            isActive: false,
            isLoaded: false,
            availability: "",
            streetIndex: 1.0,
            quantity: 1,
            weight: 0,
            price: 0,
          },
        };
        items.push(itemData);
      }

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(`Imported ${items.length} programs`);
    } catch (error) {
      throw new Error("Failed to import programs", { cause: error });
    }
  }

  /**
   * Import VR programs from JSON as items
   */
  static async importVRPrograms() {
    const pack = game.packs.get("shadowrun2e.vrprograms");
    if (!pack) throw new Error("SR2E | VR Programs compendium not found");

    sr2LogDebug("Importing VR programs...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/VirtualRealityPrograms.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      for (const program of data) {
        const itemData = {
          name: program.Name.trim(),
          type: "program",
          img: "icons/svg/item-bag.svg",
          system: {
            description: `Virtual Reality Program\nSize Multiplier: ${program.Multiplyer}`,
            rating: 1,
            type: "utility",
            multiplier: program.Multiplyer,
            memorySize: program.Multiplyer, // Rating 1 * Rating 1 * Multiplier
            loadTime: 1,
            isActive: false,
            isLoaded: false,
            availability: "",
            streetIndex: 1.0,
            quantity: 1,
            weight: 0,
            price: 0,
          },
        };
        items.push(itemData);
      }

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(`Imported ${items.length} VR programs`);
    } catch (error) {
      throw new Error("Failed to import VR programs", { cause: error });
    }
  }

  /**
   * Import gear from JSON as items
   */
  static async importGear() {
    const pack = game.packs.get("shadowrun2e.gear");
    if (!pack) throw new Error("SR2E | Gear compendium not found");

    sr2LogDebug("Importing gear...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/gear.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      // Process each category
      for (const [categoryName, categoryData] of Object.entries(data)) {
        if (!categoryData.entries || !Array.isArray(categoryData.entries)) {
          continue;
        }

        // Process each item in the category
        for (const item of categoryData.entries) {
          // Determine item type based on category
          let itemType = this._determineItemType(categoryName);

          const itemData = {
            name: item.Name.trim(),
            type: itemType,
            img: this._getItemIcon(categoryName, itemType),
            system: {
              description: `Category: ${categoryName}\nSource: ${item.BookPage || "Unknown"}`,
              category: categoryName,
              quantity: 1,
              weight: parseFloat(item.Weight) || 0,
              price: parseInt(item.Cost) || 0,
              bondCost:
                itemType === "gear"
                  ? sr2InferFocusBondCostForGearItem({
                      category: categoryName,
                      name: item.Name,
                      price: item.Cost,
                    })
                  : 0,
              // Add category-specific fields
              ...this._getCategorySpecificFields(categoryName, item),
            },
          };
          items.push(itemData);
        }
      }

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(
        `Imported ${items.length} gear items across ${Object.keys(data).length} categories`,
      );
    } catch (error) {
      throw new Error("Failed to import gear", { cause: error });
    }
  }

  /**
   * Determine Foundry item type based on gear category
   */
  static _determineItemType(categoryName) {
    const categoryMap = {
      "Edged weapon": "weapon",
      "Bow and crossbow": "weapon",
      Firearms: "weapon",
      "Rockets and Missiles": "weapon",
      Grenades: "weapon",
      "Clothing and Armor": "armor",
      Ammunition: "gear",
      "Firearms Accessories": "gear",
      Explosives: "gear",
      "S+S Vision Enhancers": "gear",
      "Surveillance and Security": "gear",
      Cyberdecks: "gear",
      "Cyberdeck Other": "gear",
      Biotech: "gear",
      "Lifestyle Extras": "gear",
      Lifestyle: "gear",
      "Magical Equipment": "gear",
      Vehiclegear: "gear",
      VehicleFire: "weapon",
      Chips: "gear",
      "Stuff With Ratings": "gear",
      Drugs: "gear",
      "Vehicle modifications": "gear",
    };

    return categoryMap[categoryName] || "gear";
  }

  /**
   * Get appropriate icon for item based on category and type
   */
  static _getItemIcon(categoryName, itemType) {
    if (itemType === "weapon") {
      return "icons/svg/sword.svg";
    } else if (itemType === "armor") {
      return "icons/svg/armor.svg";
    } else {
      return "icons/svg/item-bag.svg";
    }
  }

  /**
   * Get category-specific system fields
   */
  static _getCategorySpecificFields(categoryName, item) {
    const fields = {};

    // Weapon-specific fields
    if (
      [
        "Edged weapon",
        "Bow and crossbow",
        "Firearms",
        "Rockets and Missiles",
        "Grenades",
        "VehicleFire",
      ].includes(categoryName)
    ) {
      fields.weaponType =
        categoryName.includes("Firearms") ||
        categoryName.includes("Bow") ||
        categoryName.includes("Rockets")
          ? "ranged"
          : "melee";
      fields.concealability = parseInt(item.Concealability) || 0;
      fields.damage = item.Damage || "1L";
      fields.reach = parseInt(item.Reach) || 0;
      fields.mode = item.Mode || "SS";
      fields.ammo = {
        current: 0,
        max: parseInt(item.Ammo) || 0,
        type: item.AmmoType || "",
      };
      fields.recoil = parseInt(item.Recoil) || 0;
      fields.equipped = false;

      // Assign range type for ranged weapons
      if (fields.weaponType === "ranged") {
        fields.rangeType = this._determineRangeType(item.Name, categoryName);
      }
    }

    // Armor-specific fields
    if (categoryName === "Clothing and Armor") {
      fields.rating = parseInt(item.Ballistic) || parseInt(item.Impact) || 0;
      fields.concealability = parseInt(item.Concealability) || 0;
      fields.equipped = false;
      fields.ballistic = parseInt(item.Ballistic) || 0;
      fields.impact = parseInt(item.Impact) || 0;
    }

    // General gear fields
    fields.rating = parseInt(item.Rating) || 0;
    fields.equipped = false;
    fields.availability = item.Availability || "";
    fields.streetIndex = parseFloat(item["Street Index"]) || 1.0;

    return fields;
  }

  /**
   * Determine range type based on weapon name and category
   */
  static _determineRangeType(weaponName, categoryName) {
    const name = weaponName.toLowerCase();

    // Pistol categories
    if (name.includes("hold-out") && name.includes("light")) return "(LHOP)";
    if (name.includes("hold-out")) return "(HOPist)";
    if (name.includes("light pistol")) return "(LPist)";
    if (name.includes("machine pistol")) return "(MaPist):";
    if (name.includes("heavy pistol")) return "(HPist)";
    if (name.includes("very heavy pistol")) return "(VHP)";
    if (name.includes("medium pistol") || name.includes("pistol")) return "(MPist)";

    // Long guns
    if (name.includes("assault rifle")) return "(AsRf)";
    if (name.includes("sniper rifle")) return "(SptR)";
    if (name.includes("heavy sniper")) return "(HSR)";
    if (name.includes("sniper")) return "(Snip)";
    if (name.includes("light carbine")) return "LCarb";
    if (name.includes("carbine")) return "(Carb)";
    if (name.includes("shotgun")) return "(ShtG)";
    if (name.includes("submachine") || name.includes("smg")) return "(SMG)";

    // Machine guns
    if (name.includes("heavy machine gun") || name.includes("hmg")) return "(HMG)";
    if (name.includes("medium machine gun") || name.includes("mmg")) return "(MMG)";
    if (name.includes("light machine gun") || name.includes("lmg")) return "(LMG)";
    if (name.includes("minigun")) return "(MinG)";

    // Heavy weapons
    if (name.includes("assault cannon")) return "(ACan)";
    if (name.includes("grenade launcher")) return "(GrLn)";
    if (name.includes("missile launcher")) return "(MisLn)";
    if (name.includes("mortar")) return "(Mrtr)";
    if (name.includes("flamethrower")) return "(FlThr)";

    // Bows and crossbows
    if (name.includes("heavy crossbow")) return "(HCB)";
    if (name.includes("medium crossbow")) return "(MCB)";
    if (name.includes("light crossbow")) return "(LCB)";
    if (name.includes("crossbow")) return "(MCB)";
    if (name.includes("bow")) return "(Bow)";

    // Thrown weapons
    if (name.includes("shuriken")) return "(SH)";
    if (name.includes("throwing knife") || name.includes("thrown knife")) return "(TK)";
    if (name.includes("net")) return "(Net)";

    // Special weapons
    if (name.includes("taser")) return "(Tasr)";
    if (name.includes("spear gun")) return "(SpGn)";
    if (name.includes("blowgun")) return "(BG)";
    if (name.includes("slingshot")) return "(SS)";
    if (name.includes("sling")) return "(SL)";

    // Default based on category
    if (categoryName === "Firearms") return "(MPist)"; // Default to medium pistol
    if (categoryName === "Bow and crossbow") return "(Bow)";
    if (categoryName === "Rockets and Missiles") return "(MisLn)";

    return "(MPist)"; // Default fallback
  }

  /**
   * Import totems from JSON as items
   */
  static async importTotems() {
    const pack = game.packs.get("shadowrun2e.totems");
    if (!pack) throw new Error("SR2E | Totems compendium not found");

    sr2LogDebug("Importing totems...");

    try {
      const response = await fetch("/systems/shadowrun2e/data/totems.json");
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();

      const items = [];

      // Process both ANIMAL TOTEMS and TOTEMS sections
      const allTotems = [...(data["ANIMAL TOTEMS"] || []), ...(data["TOTEMS"] || [])];

      for (const totem of allTotems) {
        const itemData = {
          name: totem.name.trim(),
          type: "totem",
          img: "systems/shadowrun2e/icons/spirit.png",
          system: {
            description: `Environment: ${totem.environment}\n\nAdvantages:\n${totem.advantages}\n\nDisadvantages:\n${totem.disadvantages}`,
            environment: totem.environment,
            advantages: totem.advantages,
            disadvantages: totem.disadvantages,
            isSelected: false,
            quantity: 1,
            weight: 0,
            price: 0,
          },
        };
        items.push(itemData);
      }

      await this._replaceCompendiumDocuments(pack, items, "Item");
      sr2LogDebug(`Imported ${items.length} totems`);
    } catch (error) {
      throw new Error("Failed to import totems", { cause: error });
    }
  }
}
