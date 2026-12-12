import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerActorEdits } from "../../scripts/actor/edit-coordinator.js";
import { sr2QueueActorEdit } from "../../scripts/actor/document-writes.js";
import { sr2RollWithPools } from "../../scripts/actor/roll-pools.js";
import { sr2Purchase } from "../../scripts/actor/purchases.js";
import { sr2ApplyDamageToActor } from "../../scripts/actor/actor-sheet-helpers.js";
import { sr2ActorPools } from "../../scripts/pools.js";

// Each client has its own in-memory actor and socket. Foundry broadcasts
// changes to the other clients independently of system socket packets.
const context = new AsyncLocalStorage();
const as = (client, work) => context.run(client.socket, work);

function table({ gm = true, delay = 10, silent = false } = {}) {
  const contents = ["Alice", "Bob", "Zed"].map((id) => ({ id, active: true }));
  const users = {
    contents,
    get: (id) => contents.find((user) => user.id === id),
    activeGM: gm ? contents[2] : null,
  };
  let revision = 50;
  const messages = [];
  const clients = contents.map((user) => {
    const events = {};
    const socket = {
      connected: true,
      on: vi.fn((name, fn) => (events[name] = fn)),
      emit: (name, message) => {
        messages.push(message);
        if (silent) return;
        for (const other of clients) {
          if (other.socket === socket || !other.socket.connected) continue;
          queueMicrotask(() => as(other, () => other.events[name](structuredClone(message))));
        }
      },
    };
    const actor = {
      uuid: "Actor.private",
      name: "Confidential Runner",
      type: "character",
      _stats: { modifiedTime: revision },
      system: {
        pools: { hacking: { current: 1, max: 3 } },
        resources: { nuyen: 3000 },
        health: { stun: { value: 0 }, physical: { value: 0 } },
      },
      update: vi.fn(async (patch) => {
        const stamp = ++revision;
        const apply = (doc) => {
          for (const [key, value] of Object.entries(patch))
            foundry.utils.setProperty(doc, key, value);
          doc._stats.modifiedTime = stamp;
        };
        apply(actor);
        for (const other of clients) {
          if (other.actor !== actor && delay != null) setTimeout(() => apply(other.actor), delay);
        }
        return actor;
      }),
    };
    const world = { user, users, socket };
    const run = registerActorEdits(world);
    return { user, actor, socket, events, world, run };
  });
  return { clients, messages, users };
}

const dialog = { find: () => ({ is: () => true, val: () => 1 }) };

describe("coordinated edits from separate clients", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    let serial = 0;
    foundry.utils.randomID = () => "ticket-" + ++serial;
    Object.defineProperty(game, "socket", { configurable: true, get: () => context.getStore() });
    ui.notifications.warn.mockClear();
  });

  afterEach(() => {
    delete game.socket;
    delete foundry.utils.randomID;
    vi.useRealTimers();
  });

  it.each([true, false])("reserves the last die once, with a GM %s", async (gm) => {
    const { clients, messages } = table({ gm, delay: 150 });
    const dice = [];
    const rolls = clients.map((client) =>
      as(client, () =>
        sr2RollWithPools(dialog, client.actor, sr2ActorPools(client.actor), {}, async (result) => {
          dice.push(result.totalPoolDice);
          return { rollResult: { successes: 0 } };
        }),
      ),
    );
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.all(rolls);
    expect(dice).toEqual([1, 0, 0]);
    expect(clients.map((client) => client.actor.system.pools.hacking.current)).toEqual([0, 0, 0]);
    expect(messages.length).toBeGreaterThan(0);
    expect(JSON.stringify(messages)).not.toMatch(/Actor\.private|Confidential|pools|nuyen|hacking/);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("only creates one order against the same 3000 nuyen", async () => {
    const { clients } = table();
    const create = vi.fn(async () => [{}]);
    const orders = clients
      .slice(0, 2)
      .map((client) =>
        as(client, () => sr2Purchase({ recipient: client.actor, total: 2000, create })),
      );
    await vi.advanceTimersByTimeAsync(500);
    expect(await Promise.all(orders)).toEqual(["nuyen", null]);
    expect(create).toHaveBeenCalledOnce();
    expect(clients.map((client) => client.actor.system.resources.nuyen)).toEqual([
      1000, 1000, 1000,
    ]);
  });

  it("adds three simultaneous health edits instead of overwriting the other clients", async () => {
    const { clients } = table();
    const edits = clients.map((client) =>
      as(client, () => sr2ApplyDamageToActor(client.actor, "stun", 1)),
    );
    await vi.advanceTimersByTimeAsync(500);
    expect(await Promise.all(edits)).toEqual([true, true, true]);
    expect(clients.map((client) => client.actor.system.health.stun.value)).toEqual([3, 3, 3]);
  });

  it("cancels a stale edit when the previous update never reaches its client", async () => {
    const {
      clients: [first, second],
    } = table({ delay: null });
    const doEdit = vi.fn();
    const a = as(first, () => sr2ApplyDamageToActor(first.actor, "stun", 1));
    const b = as(second, () => sr2QueueActorEdit(second.actor, doEdit));
    await vi.advanceTimersByTimeAsync(3000);
    expect(await a).toBe(true);
    expect(await b).toBe(false);
    expect(doEdit).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("newer character"));
  });

  it("releases failed edits and keeps unrelated tokens independent", async () => {
    const {
      clients: [first, second, gm],
    } = table();
    let finish;
    const held = first.run(first.actor, () => new Promise((resolve) => (finish = resolve)));
    const secondEdit = vi.fn(() => {
      throw new Error("canceled");
    });
    const failed = second.run(second.actor, secondEdit);
    const rejected = expect(failed).rejects.toThrow("canceled");
    await vi.advanceTimersByTimeAsync(50);
    const independent = gm.run({ uuid: "Scene.s.Token.t.Actor.private" }, () => "ok");
    expect(await independent).toBe("ok");
    expect(secondEdit).not.toHaveBeenCalled();
    finish(true);
    expect(await held).toBe(true);
    await rejected;
    expect(await gm.run(gm.actor, () => "next")).toBe("next");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("times out without a reply while allowing manual Additional dice", async () => {
    const {
      clients: [client],
      messages,
    } = table({ silent: true });
    const edit = vi.fn();
    const queued = as(client, () => sr2QueueActorEdit(client.actor, edit));
    await vi.advanceTimersByTimeAsync(10100);
    expect(await queued).toBe(false);
    expect(edit).not.toHaveBeenCalled();
    const count = messages.length;
    const roll = vi.fn(async () => ({ rollResult: {} }));
    await as(client, () =>
      sr2RollWithPools(dialog, client.actor, [{ key: "additional", isUnlimited: true }], {}, roll),
    );
    expect(roll).toHaveBeenCalledWith(expect.objectContaining({ totalPoolDice: 1 }));
    expect(messages).toHaveLength(count);
  });

  it("stops pending and new edits when disconnected and installs only once", async () => {
    const {
      clients: [client],
    } = table({ silent: true });
    expect(registerActorEdits(client.world)).toBe(client.run);
    expect(client.socket.on).toHaveBeenCalledTimes(2);
    const edit = vi.fn();
    const queued = as(client, () => sr2QueueActorEdit(client.actor, edit));
    await vi.advanceTimersByTimeAsync(1);
    client.socket.connected = false;
    client.events.disconnect();
    expect(await queued).toBe(false);
    expect(await as(client, () => sr2QueueActorEdit(client.actor, edit))).toBe(false);
    expect(edit).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("renews active edits, expires abandoned turns, and skips packets in a solo world", async () => {
    const {
      clients: [first, second, gm],
      messages,
      users,
    } = table();
    let finish;
    const held = first.run(first.actor, () => new Promise((resolve) => (finish = resolve)));
    await vi.advanceTimersByTimeAsync(31000);
    const edit = vi.fn(() => "ok");
    const queued = second.run(second.actor, edit);
    await vi.advanceTimersByTimeAsync(20);
    expect(edit).not.toHaveBeenCalled();
    finish();
    await held;
    expect(await queued).toBe("ok");
    const abandoned = messages.find((message) => message.op === "ask");
    gm.events["system.shadowrun2e"]({ ...abandoned, ticket: "lost-client" });
    await vi.advanceTimersByTimeAsync(31000);
    expect(await gm.run(gm.actor, edit)).toBe("ok");
    users.contents[0].active = users.contents[1].active = false;
    const count = messages.length;
    expect(await gm.run(gm.actor, edit)).toBe("ok");
    expect(messages).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("checks the elected coordinator again after local document propagation", async () => {
    const {
      clients: [first, second],
      users,
    } = table({ delay: 100 });
    const edit = vi.fn();
    const held = as(first, () => sr2ApplyDamageToActor(first.actor, "stun", 1));
    const queued = as(second, () => sr2QueueActorEdit(second.actor, edit));
    await vi.advanceTimersByTimeAsync(95);
    users.activeGM = null;
    await vi.advanceTimersByTimeAsync(100);
    expect(await held).toBe(true);
    expect(await queued).toBe(false);
    expect(edit).not.toHaveBeenCalled();
  });

  it("does not accept unsolicited work or hang on duplicate requests", async () => {
    const {
      clients: [first, second, gm],
      messages,
    } = table();
    const handle = gm.events["system.shadowrun2e"];
    for (const bad of [
      null,
      { op: "grant", user: "Zed", stamp: 0 },
      { op: "update", actor: "Actor.private", patch: { balance: 100 } },
    ])
      handle(bad);
    let finish;
    const held = first.run(first.actor, () => new Promise((resolve) => (finish = resolve)));
    await vi.advanceTimersByTimeAsync(5);
    handle(messages.find((m) => m.op === "ask"));
    const next = second.run(second.actor, () => "second");
    finish();
    await held;
    expect(await next).toBe("second");
    expect(gm.actor.update).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
