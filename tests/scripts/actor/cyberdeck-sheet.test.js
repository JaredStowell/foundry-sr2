import { beforeAll, describe, expect, it, vi } from "vitest";
import { sr2ProgramUsage, sr2ProgramPatch } from "../../../scripts/rules/matrix-rigging.js";

let SR2Actor, SR2Item, SR2CyberdeckSheet, SR2ItemSheet, SR2VehicleSheet;
beforeAll(async () => {
  globalThis.Actor = class {};
  globalThis.Item = class {};
  globalThis.ActorSheet = class {
    constructor(actor) {
      this.actor = actor;
      this.render = vi.fn();
    }
    getData() {
      return { items: this.actor.items.map((i) => i.toObject()) };
    }
  };
  globalThis.ItemSheet = class {
    constructor(item) {
      this.item = item;
    }
    getData() {
      return {};
    }
  };
  ({ SR2Actor } = await import("../../../scripts/actor/actor.js"));
  ({ SR2Item } = await import("../../../scripts/item/item.js"));
  ({ SR2CyberdeckSheet } = await import("../../../scripts/actor/cyberdeck-sheet.js"));
  ({ SR2VehicleSheet } = await import("../../../scripts/actor/vehicle-sheet.js"));
  ({ SR2ItemSheet } = await import("../../../scripts/item/item-sheet.js"));
});

function prepare(doc) {
  doc.toObject = () => ({ type: doc.type, system: structuredClone(doc.system) });
  doc.update = vi.fn(async (changes) => {
    for (const [path, value] of Object.entries(changes))
      foundry.utils.setProperty(doc, path, value);
    doc.prepareDerivedData?.();
    doc.parent?.prepareDerivedData?.();
    return doc;
  });
  return doc;
}

function setup() {
  const actor = prepare(
    Object.assign(new SR2Actor(), {
      type: "cyberdeck",
      system: {
        persona: 4,
        personaPrograms: { body: 3, evasion: 3, masking: 3, sensors: 3 },
        memory: { used: 50, total: 100 },
        storage: { used: 70, total: 1000 },
        damage: { icon: { value: 5 } },
      },
      getRollData: () => ({}),
    }),
  );
  const program = prepare(
    Object.assign(new SR2Item(), {
      type: "program",
      id: "p",
      parent: actor,
      system: { rating: 3, multiplier: 2, memorySize: 8, isLoaded: true, isActive: false },
    }),
  );
  actor.items = [program];
  actor.items.get = (id) => actor.items.find((i) => i.id === id);
  actor.prepareDerivedData();
  return { actor, program, sheet: new SR2CyberdeckSheet(actor), editor: new SR2ItemSheet(program) };
}
const change = (name) => ({ target: { name } });
const click = (dataset) => ({ preventDefault() {}, currentTarget: { dataset } });

describe("deck, item editor and prepared data", () => {
  it("ignores stale sizes in memory and storage and does not save just by opening a sheet", async () => {
    const { actor, program, sheet, editor } = setup();
    const data = sheet.getData();
    expect(data.programs[0].system.calculatedSize).toBe(18);
    expect([
      data.memoryUsed,
      actor.system.storage.used,
      (await editor.getData()).system.memorySize,
    ]).toEqual([18, 18, 18]);
    expect(program.system.memorySize).toBe(8);
    expect(program.update).not.toHaveBeenCalled();
    expect(actor.update).not.toHaveBeenCalled();
    expect(
      sr2ProgramUsage([
        program,
        { type: "gear" },
        { type: "program", system: { rating: 3, multiplier: 1.2 } },
      ]),
    ).toEqual({ memory: 18, storage: 28.8 });
    expect(sr2ProgramPatch(program.system, { "system.memorySize": 1 })).toEqual({});
  });
  it("merges edits from two stale forms using the current other factor and ignores unedited inputs", async () => {
    const { actor, program, sheet, editor } = setup();
    await Promise.all([
      sheet._updateObject(change("items.p.system.rating"), {
        "items.p.system.rating": "4",
        "items.p.system.memorySize": 1,
        "system.damage.icon.value": 1,
      }),
      editor._updateObject(change("system.multiplier"), {
        "system.multiplier": 2.5,
        "system.rating": 3,
        "system.memorySize": 18,
      }),
    ]);
    expect(program.update.mock.calls.map(([patch]) => patch)).toEqual([
      { "system.rating": 4, "system.memorySize": 32 },
      { "system.multiplier": 2.5, "system.memorySize": 40 },
    ]);
    expect(actor.system.memory.used).toBe(40);
    expect((await editor.getData()).system.memorySize).toBe(40);
    await sheet._updateObject(change("items.p.system.type"), {
      "items.p.system.type": "utility",
      "items.p.system.rating": 1,
    });
    await sheet._updateObject(
      {},
      { "items.p.system.type": "defense", "system.damage.icon.value": 0 },
    );
    expect(program.system).toMatchObject({ type: "utility", rating: 4 });
    expect(actor.update).not.toHaveBeenCalled();
  });
  it("caps the changed persona field against live siblings, and trims from sensors first when MPCP drops", async () => {
    const { actor, sheet } = setup();
    await sheet._updateObject(change("system.personaPrograms.body"), {
      "system.personaPrograms.body": 4,
      "system.personaPrograms.sensors": 0,
    });
    expect(actor.update).toHaveBeenCalledWith({ "system.personaPrograms.body": 3 });
    expect(sheet.render).toHaveBeenCalledWith(false);
    await sheet._updateObject(change("system.persona"), { "system.persona": 2 });
    expect(actor.system.personaPrograms).toEqual({ body: 3, evasion: 1, masking: 1, sensors: 1 });
    expect(sheet.getData().personaProgramTotal).toBe(6);
  });
  it.each(["body", "evasion", "masking", "sensors"])(
    "reserves one point in every slot while %s changes",
    async (key) => {
      const { actor, sheet } = setup();
      actor.system.persona = 2;
      actor.system.personaPrograms = { body: 0, evasion: 1, masking: 1, sensors: 1 };
      expect(sheet.getData().personaProgramOver).toBe(true);
      expect(actor.update).not.toHaveBeenCalled();
      const path = `system.personaPrograms.${key}`;
      await sheet._updateObject(change(path), { [path]: 9 });
      expect(actor.system.personaPrograms[key]).toBe(3);
      expect(Object.values(actor.system.personaPrograms).sort()).toEqual([1, 1, 1, 3]);
      await sheet._updateObject(change(path), { [path]: 0 });
      expect(actor.system.personaPrograms[key]).toBe(1);
      expect(sheet.getData().personaProgramOver).toBe(false);
    },
  );
  it("rejects impossible MPCP but allows an old deck to be repaired", async () => {
    const { actor, sheet } = setup();
    expect(await sheet._updateObject(change("system.persona"), { "system.persona": 1 })).toBe(
      false,
    );
    expect(actor.update).not.toHaveBeenCalled();
    expect(await actor._preUpdate({ system: { persona: 1 } }, {}, {})).toBe(false);
    actor.system.persona = 1;
    expect(sheet.getData().invalidMpcp).toBe(true);
    expect(await sheet._updateObject(change("system.persona"), { "system.persona": 2 })).toBe(true);
    expect(sheet.getData().invalidMpcp).toBe(false);
  });
  it("checks projected active and storage memory from every editor and permits exact fits", async () => {
    const { actor, program, sheet, editor } = setup();
    const toggle = (toggle) => sheet._onProgramToggle(click({ programId: "p", toggle }));
    program.system.isLoaded = false;
    actor.system.memory.total = 10;
    await toggle("loaded");
    expect(program.system.isLoaded).toBe(false);
    expect(program.update).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("18 Mp"));
    actor.system.memory.total = 18;
    await toggle("loaded");
    await toggle("active");
    expect(program.system.isActive).toBe(true);
    expect(sheet.getData().memoryAvailable).toBe(0);
    expect(
      await sheet._updateObject(change("items.p.system.rating"), { "items.p.system.rating": 4 }),
    ).toBe(false);
    expect(
      await editor._updateObject(change("system.multiplier"), { "system.multiplier": 3 }),
    ).toBe(false);
    expect(
      await sheet._updateObject(change("system.memory.total"), { "system.memory.total": 17 }),
    ).toBe(false);
    expect(actor.system.memory.total).toBe(18);
    expect(program.system.rating).toBe(3);
    expect(program.system.multiplier).toBe(2);
    await toggle("loaded");
    actor.system.storage.total = 18;
    expect(await editor._updateObject(change("system.rating"), { "system.rating": 4 })).toBe(false);
    expect(await actor._preUpdate({ "system.storage.total": 17 }, {}, {})).toBe(false);
    expect(program.system.isActive).toBe(false);
  });
  it("keeps a single loaded copy even across rating differences and queued toggles", async () => {
    const { actor, program, sheet } = setup();
    program.name = " Analyze  ";
    program.system.isLoaded = false;
    const other = prepare({
      id: "q",
      name: "analyze",
      parent: actor,
      type: "program",
      system: { rating: 1, multiplier: 1, isLoaded: false },
    });
    actor.items.push(other);
    const toggle = (programId) => sheet._onProgramToggle(click({ programId, toggle: "loaded" }));
    await Promise.all([toggle("p"), toggle("q")]);
    expect(program.system.isLoaded).toBe(true);
    expect(other.system.isLoaded).toBe(false);
    await toggle("p");
    await toggle("q");
    expect(other.system.isLoaded).toBe(true);
  });
  it("allows recovery on an over-capacity legacy deck but no new activation", async () => {
    const { actor, program, sheet, editor } = setup();
    actor.system.memory.total = 6;
    actor.system.storage.total = 7;
    expect(sheet.getData().overCapacity).toBe(true);
    await sheet._onProgramToggle(click({ programId: "p", toggle: "active" }));
    expect(program.system.isActive).toBe(false);
    expect(await editor._updateObject(change("system.rating"), { "system.rating": 2 })).toBe(true);
    expect(await editor._updateObject(change("system.rating"), { "system.rating": 1 })).toBe(true);
    expect(sheet.getData().overCapacity).toBe(false);
  });
  it("checks a Foundry program batch as a unit, including drops and direct document edits", async () => {
    const { actor, program } = setup();
    program.name = "Analyze";
    const additions = ["Read", "Search"].map((name, i) => ({
      id: `a${i}`,
      name,
      type: "program",
      system: { rating: 2, isLoaded: true, multiplier: 2 },
    }));
    const options = { parent: actor };
    actor.system.storage.total = 30;
    expect(await SR2Item._preCreateOperation(additions, options, {})).toBe(false);
    actor.system.storage.total = 34;
    expect(await SR2Item._preCreateOperation(additions, options, {})).not.toBe(false);
    actor.items.push(...additions);
    actor.system.memory.total = 34;
    const update = (updates) =>
      SR2Item._preUpdateOperation(actor.items, { ...options, updates }, {});
    expect(await update([{ _id: "a0", system: { rating: 3 } }])).toBe(false);
    expect(await update([{ _id: "a0", name: "ANALYZE" }])).toBe(false);
    expect(
      await update([
        { _id: "p", "system.rating": 2 },
        { _id: "a0", system: { rating: 3 } },
      ]),
    ).not.toBe(false);
    expect(await update([{ _id: "p", system: { isLoaded: false, isActive: true } }])).toBe(false);
  });
  it("checks load state in the queue and clears active and used memory when unloading", async () => {
    const { actor, program, sheet } = setup();
    const toggle = (toggle) => sheet._onProgramToggle(click({ programId: "p", toggle }));
    await Promise.all([toggle("active"), toggle("loaded"), toggle("active")]);
    expect(program.system).toMatchObject({ isLoaded: false, isActive: false });
    expect(program.update).toHaveBeenCalledTimes(2);
    expect(actor.system.memory.used).toBe(0);
    expect(actor.system.storage.used).toBe(18);
    await Promise.all([toggle("loaded"), toggle("active")]);
    expect(program.system).toMatchObject({ isLoaded: true, isActive: true });
    expect(actor.system.memory.used).toBe(18);
  });
  it("repairs against live damage, including rapid clicks and unconfirmed edits", async () => {
    const { actor, sheet } = setup();
    const one = click({ amount: "1" });
    await Promise.all([sheet._onRepairDamage(one), sheet._onRepairDamage(one)]);
    expect(actor.system.damage.icon.value).toBe(3);
    actor.update.mockResolvedValueOnce(undefined);
    ui.notifications.info.mockClear();
    expect(await sheet._onRepairDamage(one)).toBe(false);
    expect(ui.notifications.info).not.toHaveBeenCalled();
    actor.system.damage.icon.value = 9;
    expect(await sheet._onRepairDamage(click({ amount: "all" }))).toBe(true);
    expect(actor.system.damage.icon.value).toBe(0);
    const vehicle = prepare({ system: { health: { value: 6 } } });
    const vehicleSheet = new SR2VehicleSheet(vehicle);
    await vehicleSheet._onRepairDamage(click({ amount: "all" }));
    expect(vehicle.system.health.value).toBe(0);
  });
});
