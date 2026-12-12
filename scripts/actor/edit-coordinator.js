// Cooperating clients take turns reading and updating the same live document.
// The coordinator sees opaque queue keys and revisions only. It never executes
// a remote edit, looks up a document, or grants a Foundry permission.
const channel = "system.shadowrun2e";
const requestTimeout = 10000;
const lease = 30000;
const propagationTimeout = 2000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function keyFor(uuid) {
  // A collision only serializes two unrelated actors. Never broadcast names,
  // document UUIDs, balances, submitted fields, or roll results.
  let hash = 2166136261;
  for (let i = 0; i < uuid.length; i++) hash = Math.imul(hash ^ uuid.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function revision(actor) {
  const doc = actor.isToken ? actor.token : actor;
  return doc?._stats?.modifiedTime ?? doc?._source?._stats?.modifiedTime ?? 0;
}

function coordinator(world) {
  const active = world.users.contents.filter((user) => user.active);
  if (active.length <= 1) return null;
  return world.users.activeGM?.id ?? active.map((user) => user.id).sort()[0];
}

export class SR2EditUnavailable extends Error {}

export function registerActorEdits(world = game) {
  const socket = world.socket;
  if (!socket?.on || !world.users?.contents) return;
  if (clients.has(socket)) return clients.get(socket);

  const me = world.user.id;
  const queues = new Map();
  const waiting = new Map();
  const revisions = new Map();

  function send(message, destination) {
    if (destination === me) receive(message);
    else if (socket.connected !== false) socket.emit(channel, message);
  }

  function release(entry, stamp) {
    const line = queues.get(entry.key);
    const position = line?.indexOf(entry) ?? -1;
    if (position < 0) return;
    clearTimeout(entry.timer);
    line.splice(position, 1);
    if (position !== 0) return;
    if (Number.isSafeInteger(stamp) && stamp > 0) {
      revisions.delete(entry.key);
      revisions.set(entry.key, stamp);
      if (revisions.size > 512) revisions.delete(revisions.keys().next().value);
    }
    if (line.length) grant(line[0]);
    else queues.delete(entry.key);
  }

  function renew(entry) {
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => release(entry), lease);
  }

  function grant(entry) {
    renew(entry);
    const { key, ticket, user } = entry;
    send({ op: "grant", leader: me, key, ticket, user, stamp: revisions.get(key) ?? 0 }, user);
  }

  function receive(message) {
    if (!message || typeof message !== "object") return;
    const { op, leader, user, key, ticket, stamp } = message;
    if (op === "grant") {
      const request = waiting.get(ticket);
      if (
        request &&
        user === me &&
        request.leader === leader &&
        request.key === key &&
        Number.isSafeInteger(stamp) &&
        stamp >= 0
      )
        request.resolve(stamp);
      return;
    }
    if (
      leader !== me ||
      !Number.isInteger(key) ||
      key < 0 ||
      key > 0xffffffff ||
      typeof user !== "string" ||
      typeof ticket !== "string" ||
      !/^[\w-]{8,64}$/.test(ticket) ||
      !world.users.get(user)?.active
    )
      return;
    const line = queues.get(key) ?? [];
    const entry = line.find((item) => item.ticket === ticket && item.user === user);
    if (op === "ask") {
      if (
        entry ||
        coordinator(world) !== me ||
        line.length >= 32 ||
        (!line.length && queues.size >= 512)
      )
        return;
      const next = { key, ticket, user };
      line.push(next);
      queues.set(key, line);
      if (line.length === 1) grant(next);
      else next.timer = setTimeout(() => release(next), requestTimeout);
    } else if (entry && op === "done") release(entry, stamp);
    else if (entry && entry === line[0] && op === "renew") renew(entry);
  }

  function disconnect() {
    for (const line of queues.values()) for (const entry of line) clearTimeout(entry.timer);
    queues.clear();
    revisions.clear();
    for (const entry of waiting.values()) entry.resolve(null);
  }
  socket.on(channel, receive);
  socket.on("disconnect", disconnect);

  async function run(actor, edit) {
    if (socket.connected === false) throw new SR2EditUnavailable("Foundry is disconnected.");
    const leader = coordinator(world);
    if (!leader || !actor.uuid) return edit();
    const ticket = foundry.utils.randomID();
    const key = keyFor(actor.uuid);
    const message = { leader, user: me, ticket, key };
    const current = () => socket.connected !== false && leader === coordinator(world);
    let timer;
    let heartbeat;
    let started = false;
    try {
      const stamp = await new Promise((resolve) => {
        waiting.set(ticket, { leader, key, resolve });
        timer = setTimeout(() => resolve(null), requestTimeout);
        send({ ...message, op: "ask" }, leader);
      });
      clearTimeout(timer);
      waiting.delete(ticket);
      if (stamp == null || !current()) throw new SR2EditUnavailable("Could not reserve this edit.");
      // Foundry can still be processing the previous broadcast. Read the live
      // document only after it catches up, or cancel instead of overwriting it.
      const deadline = Date.now() + propagationTimeout;
      while (revision(actor) < stamp) {
        if (Date.now() >= deadline || !current())
          throw new SR2EditUnavailable("Waiting for a newer character update.");
        await wait(25);
      }
      if (!current()) throw new SR2EditUnavailable("The connected users changed.");
      started = true;
      heartbeat = setInterval(() => {
        if (current()) send({ ...message, op: "renew" }, leader);
      }, lease / 3);
      return await edit();
    } finally {
      clearTimeout(timer);
      clearInterval(heartbeat);
      waiting.delete(ticket);
      send({ ...message, op: "done", stamp: started ? revision(actor) : 0 }, leader);
    }
  }

  clients.set(socket, run);
  return run;
}

const clients = new WeakMap();

export function sr2CoordinateEdit(actor, edit) {
  const run = clients.get(globalThis.game?.socket);
  return run ? run(actor, edit) : edit();
}
