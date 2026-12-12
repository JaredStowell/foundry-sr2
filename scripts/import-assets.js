import { sr2ProgramMemorySize, sr2ProgramUsage } from "./rules/matrix-rigging.js";

const text = (value) => String(value ?? "").trim();
const number = (value, fallback = 0) => {
  const parsed = Number.parseFloat(text(value).replace(/[¥$,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : fallback;
};
export const sr2ImportName = (value) =>
  text(typeof value === "string" ? value : (value?.name ?? value?.Name ?? value?.model));

export function sr2ImportRows(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "string" || sr2ImportName(value)) return [value];
  if (typeof value === "object") return Object.values(value).flat();
  return [value];
}

// Look up only names. Imported files cannot change the URLs we load or supply
// Foundry permissions, document IDs or executable content for linked assets.
export function sr2ImportCatalog(data) {
  const result = new Map();
  for (const row of sr2ImportRows(data)) {
    const name = sr2ImportName(row).toLowerCase();
    if (name && !result.has(name)) result.set(name, row);
  }
  return result;
}

export function sr2ImportRecord(entry, catalog) {
  const name = sr2ImportName(entry);
  const raw = typeof entry === "object" && entry ? entry : {};
  return { ...catalog?.get(name.toLowerCase()), ...raw, ...raw.system, name };
}

function assetFields(record, operatorId) {
  return {
    operatorId,
    model: text(record.model) || sr2ImportName(record),
    cost: number(record.cost ?? record.Cost ?? record["$Cost"]),
    availability: text(record.availability ?? record.Availability),
    streetIndex: number(record.streetIndex ?? record["Street Index"], 1),
    bookPage: text(record.bookPage ?? record.BookPage ?? record["Book.Page"]),
  };
}

export function sr2BuildDeckActor(record, operatorId = "") {
  const name = sr2ImportName(record);
  const deck = {
    ...assetFields(record, operatorId),
    persona: number(record.persona ?? record.Persona ?? record.MPCP, 2),
    hardening: number(record.hardening ?? record.Hardening),
    memory: { total: number(record.memory?.total ?? record.memory ?? record.Memory, 100), used: 0 },
    storage: {
      total: number(record.storage?.total ?? record.storage ?? record.Storage, 500),
      used: 0,
    },
    load: number(record.load ?? record.Load, 5),
    ioSpeed: number(record.ioSpeed ?? record["I/O Speed"], 1),
    responseIncrease: number(record.responseIncrease ?? record["Response Increase"]),
    damage: { icon: { value: number(record.damage?.icon?.value ?? record.iconDamage), max: 10 } },
  };
  const slots = record.personaPrograms ?? record.PersonaPrograms;
  if (slots) {
    deck.personaPrograms = Object.fromEntries(
      ["body", "evasion", "masking", "sensors"].map((key) => [
        key,
        number(slots[key] ?? slots[key[0].toUpperCase() + key.slice(1)], 1),
      ]),
    );
  }
  deck.biography = `Model: ${name}\nPersona: ${deck.persona}\nHardening: ${deck.hardening}\nMemory: ${deck.memory.total} MP\nStorage: ${deck.storage.total} MP\nLoad: ${deck.load}\nI/O Speed: ${deck.ioSpeed}\nResponse Increase: ${deck.responseIncrease}\nCost: ¥${deck.cost}\nAvailability: ${deck.availability}\nSource: ${deck.bookPage}`;
  return { name, type: "cyberdeck", img: "systems/shadowrun2e/icons/cyberdeck.png", system: deck };
}

export function sr2BuildVehicleActor(record, drone = false, operatorId = "") {
  const name = sr2ImportName(record);
  const vehicleType = drone
    ? "drone"
    : record.vehicleType ||
      (/aircraft|helicopter|plane|vtol/i.test(name)
        ? "air"
        : /boat|ship|marine|hydrofoil/i.test(name)
          ? "water"
          : "ground");
  const system = {
    ...assetFields(record, operatorId),
    vehicleType,
    notes: text(record.notes ?? record.Notes),
    seating: text(record.seating ?? record.Seating) || (drone ? "-" : ""),
    health: { value: number(record.health?.value ?? record.damage), max: 10 },
  };
  const [on, off] = text(record.Handling).split("/");
  system.handling = {
    on: number(record.handling?.on ?? on),
    off: number(record.handling?.off ?? off, number(on)),
  };
  const lines = [`Model: ${name}`, `Handling: ${system.handling.on}/${system.handling.off}`];
  for (const pair of ["Speed/Accel", "Body/Armor", "Sig/Autonav", "Pilot/Sensor", "Cargo/Load"]) {
    const values = text(record[pair]).split("/");
    const names = pair.toLowerCase().split("/");
    names.forEach((key, i) => {
      system[key] = number(record[key] ?? values[i]);
    });
    lines.push(`${pair}: ${names.map((key) => system[key]).join("/")}`);
  }
  system.biography = [
    ...lines,
    `Seating: ${system.seating}`,
    `Cost: ${system.cost}`,
    `Availability: ${system.availability}`,
    `Street Index: ${system.streetIndex}`,
    `Notes: ${system.notes}`,
    `Source: ${system.bookPage}`,
  ].join("\n");
  return {
    name,
    type: "vehicle",
    img: `systems/shadowrun2e/icons/${drone ? "drone" : "vehicle"}.png`,
    system,
  };
}

function deckPrograms(deck, catalog, warnings) {
  const programs = [];
  for (const raw of sr2ImportRows(deck.programs ?? deck.Programs ?? deck.items)) {
    const program = sr2ImportRecord(raw, catalog);
    if (!program.name || (raw?.type && raw.type !== "program" && raw.system)) {
      warnings.push(`${deck.name}: skipped an unsupported deck item.`);
      continue;
    }
    const multiplier = program.multiplier ?? program.Multiplier ?? program.Multiplyer;
    if (!number(multiplier)) warnings.push(`${program.name}: verify the program multiplier.`);
    const isLoaded = Boolean(program.isLoaded ?? program.loaded ?? program.Loaded);
    const system = {
      type: text(program.type ?? program.Type) || "utility",
      rating: Math.max(1, Math.floor(number(program.rating ?? program.Rating, 1))),
      multiplier: Math.max(0, number(multiplier)) || 1,
      isLoaded,
      isActive: isLoaded && Boolean(program.isActive ?? program.active ?? program.Active),
      price: number(program.price ?? program.Cost),
    };
    system.memorySize = sr2ProgramMemorySize(system);
    programs.push({ type: "program", name: program.name, img: "icons/svg/book.svg", system });
  }
  return programs;
}

export function sr2ImportedAssets(data, { catalogs = {}, warnings = [] } = {}) {
  const assets = [];
  const selected = data.selectedDeckIndex;
  const selectedIndex =
    (typeof selected === "number" || typeof selected === "string") && /^\d+$/.test(String(selected))
      ? Number(selected)
      : -1;
  for (const group of ["decks", "vehicles", "drones"]) {
    const rows = sr2ImportRows(group === "decks" ? (data.decks ?? data.cyberdecks) : data[group]);
    rows.forEach((entry, index) => {
      const row = sr2ImportRecord(entry, catalogs[group]);
      if (!row.name) {
        warnings.push(`Skipped unnamed entry in ${group} at position ${index + 1}.`);
        return;
      }
      const isDeck = group === "decks";
      if (isDeck ? !(row.persona ?? row.Persona ?? row.MPCP) : !(row.handling ?? row.Handling)) {
        warnings.push(
          `${row.name}: incomplete ${isDeck ? "deck" : "vehicle"} ratings. Check defaults.`,
        );
      }
      const actor = isDeck ? sr2BuildDeckActor(row) : sr2BuildVehicleActor(row, group === "drones");
      if (isDeck) {
        actor.items = deckPrograms(row, catalogs.programs, warnings);
        const usage = sr2ProgramUsage(actor.items);
        if (usage.memory > actor.system.memory.total || usage.storage > actor.system.storage.total)
          warnings.push(`${row.name}: imported programs exceed capacity. Review the deck.`);
      } else if (row.items?.length || row.mods?.length || row.equipment?.length) {
        warnings.push(`${row.name}: vehicle gear and modifications require manual entry.`);
      }
      assets.push({ actor, selected: isDeck && selectedIndex === index });
    });
  }
  if (selectedIndex >= 0 && !assets.some((entry) => entry.selected))
    warnings.push("The selected deck was not present. Choose a deck on Main.");
  return assets;
}
