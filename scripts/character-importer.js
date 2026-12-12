/**
 * Character Importer for Shadowrun 2E
 * Imports characters from JSON files into Foundry actors
 */
import {
  sr2BuildImportedActorData,
  sr2BuildImportedContactActorData,
  sr2BuildImportedItemData,
  sr2BuildImportedBiography,
} from "./character-importer-helpers.js";
import {
  sr2ImportCatalog,
  sr2ImportRows,
  sr2ImportedAssets,
  sr2ImportName,
} from "./import-assets.js";
import { sr2AuditIssue } from "./audit/history.js";

const escape = (text) =>
  String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

async function importCatalogs(data, warnings) {
  const catalogs = {};
  const files = {
    cyberware: "cyberware",
    bioware: "bioware",
    totems: "totems",
    decks: "cyberdeck",
    vehicles: "vehicles",
    drones: "drones",
    programs: "programs",
  };
  const decks = sr2ImportRows(data.decks ?? data.cyberdecks);
  const sources = {
    ...data,
    decks,
    totems: data.magicalTotem ?? data.totem,
    programs: decks.some((d) => d?.programs || d?.Programs || d?.items),
  };
  await Promise.all(
    Object.entries(files).map(async ([key, file]) => {
      if (!sr2ImportRows(sources[key]).length) return;
      try {
        const response = await fetch(`/systems/shadowrun2e/data/${file}.json`);
        if (!response.ok) throw new Error(String(response.status));
        catalogs[key] = sr2ImportCatalog(await response.json());
      } catch {
        warnings.push(`${key}: catalog unavailable. Verify the imported ratings.`);
      }
    }),
  );
  return catalogs;
}

function importWarnings(actor, warnings) {
  if (!warnings.length) return;
  const unique = [...new Set(warnings)];
  const summary =
    unique.slice(0, 5).join(" ") +
    (unique.length > 5 ? ` Plus ${unique.length - 5} more. See the Audit Log.` : "");
  ui.notifications.warn(escape(`${actor.name} imported with notes. ${summary}`), {
    permanent: true,
  });
  for (const line of unique) sr2AuditIssue(actor, "Character import", line);
}

async function linkFoci(actor, data, items, created, { links, warnings }) {
  const changes = [];
  for (const { item, spell } of links) {
    const source = sr2ImportRows(data.spells).find(
      (s) => String(s?.id ?? s?._id ?? s?.Id ?? "") === spell,
    );
    const name = (sr2ImportName(source) || spell).toLowerCase();
    const choices = created.filter(
      (i) => i.type === "spell" && i.name.trim().toLowerCase() === name,
    );
    const focus = created[items.indexOf(item)];
    if (
      choices.length !== 1 ||
      !choices[0].id ||
      !focus?.id ||
      focus.name !== item.name ||
      focus.type !== "gear"
    ) {
      warnings.push(`${item.name}: could not uniquely match ${spell}. Check the spell link.`);
      continue;
    }
    changes.push({ _id: focus.id, "system.focus.spellId": choices[0].id });
  }
  if (!changes.length) return;
  const updated = await actor.updateEmbeddedDocuments("Item", changes);
  if (updated?.length !== changes.length)
    warnings.push("Some spell links were not saved. Check the foci.");
}

export class SR2CharacterImporter {
  static _skillCatalogPromise = null;

  /**
   * Show the character import dialog
   */
  static async showImportDialog() {
    const dialog = new Dialog(
      {
        title: "Import Shadowrun 2E Character",
        content: `
        <form>
          <div class="form-group">
            <label>Character JSON File:</label>
            <input type="file" name="characterFile" accept=".json" required>
          </div>
          <div class="form-group">
            <label>
              <input type="checkbox" name="createItems" checked>
              Import skills, gear, spells, foci, implants, decks and vehicles
            </label>
          </div>
          <div class="form-group">
            <label>
              <input type="checkbox" name="createContacts" checked>
              Create contact actors
            </label>
          </div>
        </form>
      `,
        buttons: {
          import: {
            icon: '<i class="fas fa-upload"></i>',
            label: "Import Character",
            callback: (html) => this._processImport(html),
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Cancel",
          },
        },
        default: "import",
      },
      { classes: ["dialog", "sr2-dialog"] },
    );

    dialog.render(true);
  }

  /**
   * Process the character import
   */
  static async _processImport(html) {
    const fileInput = html.find('input[name="characterFile"]')[0];
    const createItems = html.find('input[name="createItems"]').is(":checked");
    const createContacts = html.find('input[name="createContacts"]').is(":checked");

    if (!fileInput.files.length) {
      ui.notifications.error("Please select a character file to import.");
      return;
    }

    const file = fileInput.files[0];

    try {
      const text = await file.text();
      const characterData = JSON.parse(text);

      ui.notifications.info("Importing character...");

      const warnings = [];
      const actor = await this._createCharacterActor(
        characterData,
        createItems,
        createContacts,
        warnings,
      );
      if (!warnings.length)
        ui.notifications.success(escape(`Character "${actor.name}" imported successfully!`));
      actor.sheet.render(true);
    } catch (error) {
      console.error("Character import failed:", error);
      ui.notifications.error("Failed to import character. Check console for details.");
    }
  }

  static async _loadSkillCatalog() {
    if (this._skillCatalogPromise) return this._skillCatalogPromise;

    this._skillCatalogPromise = (async () => {
      if (typeof fetch !== "function") return {};

      try {
        const response = await fetch("/systems/shadowrun2e/data/skills.json");
        if (!response.ok) throw new Error(`Unexpected status ${response.status}`);
        return await response.json();
      } catch (error) {
        console.warn("SR2E | Failed to load skills catalog for character import", error);
        return {};
      }
    })();

    return this._skillCatalogPromise;
  }

  /**
   * Create the character actor from JSON data
   */
  static async _createCharacterActor(
    data,
    createItems = true,
    createContacts = true,
    warnings = [],
  ) {
    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      data.system ||
      !data.attributes
    ) {
      throw new Error("Expected a character generator export with attributes.");
    }
    const options = { warnings, links: [] };
    let items = [];
    let assets = [];
    if (createItems) {
      const [skillCatalog, catalogs] = await Promise.all([
        this._loadSkillCatalog(),
        importCatalogs(data, warnings),
      ]);
      Object.assign(options, { skillCatalog, catalogs });
      items = sr2BuildImportedItemData(data, options);
      assets = sr2ImportedAssets(data, options);
      for (const key of ["inventory", "mods", "complexForms", "programs"]) {
        if (sr2ImportRows(data[key]).length)
          warnings.push(`Review ${key} manually. This collection was skipped.`);
      }
    }
    const actorData = sr2BuildImportedActorData(data, { items, warnings });
    const actor = await Actor.create(actorData, { sr2CharacterImport: true });
    if (!actor) throw new Error("Character creation was canceled.");
    // From this point the character exists. Keep partial work visible, report any
    // missing records and avoid suggesting a second import over the first.
    if (items.length) {
      try {
        const created = await actor.createEmbeddedDocuments("Item", items);
        if (created?.length !== items.length) {
          warnings.push(
            `Created ${created?.length ?? 0} of ${items.length} items. Check the inventory before play.`,
          );
        } else {
          await linkFoci(actor, data, items, created, options);
        }
      } catch (error) {
        console.warn("SR2E | Incomplete character items", error);
        warnings.push("Some items or focus links were not saved. Review the inventory.");
      }
    }
    for (const asset of assets) {
      const record = asset.actor;
      record.system.operatorId = actor.id;
      try {
        const linked = await Actor.create(record, { sr2CharacterImport: true });
        if (!linked) throw new Error("Creation canceled");
        if (record.items?.length && linked.items?.size !== record.items.length)
          warnings.push(`${record.name}: check the imported programs.`);
        if (asset.selected) {
          const result = await actor.update({ "system.operation.deckId": linked.id });
          if (!result || actor.system?.operation?.deckId !== linked.id)
            warnings.push("The chosen deck could not be selected. Choose it on Main.");
        }
      } catch (error) {
        console.warn("SR2E | Failed to import or select an asset", error);
        warnings.push(`Check the creation and link for ${record.name}.`);
      }
    }
    if (createContacts) {
      for (const contact of sr2ImportRows(data.contacts)) {
        const record = sr2BuildImportedContactActorData(contact, {
          characterName: actor.name,
          leaderId: actor.id,
        });
        if (!record) {
          warnings.push("Skipped a contact with no name.");
          continue;
        }
        try {
          if (!(await Actor.create(record)))
            warnings.push(`Contact ${record.name} was not created.`);
        } catch {
          warnings.push(`Could not create contact ${record.name}.`);
        }
      }
    }
    importWarnings(actor, warnings);
    return actor;
  }

  /**
   * Generate character biography from import data
   */
  static _generateBiography(data) {
    return sr2BuildImportedBiography(data);
  }
}
