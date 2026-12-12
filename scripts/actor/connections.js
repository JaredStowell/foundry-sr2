import { sr2NormalizeContactLevel } from "../sr2-rules.js";

export const SR2_SPIRIT_TYPES = Object.freeze({
  elemental: "Elemental",
  nature: "Nature Spirit",
  city: "City Spirit",
  hearth: "Hearth Spirit",
  ancestor: "Ancestor Spirit",
  task: "Task Spirit",
  guidance: "Guidance Spirit",
  plant: "Plant Spirit",
  beast: "Beast Spirit",
  water: "Water Elemental",
  air: "Air Elemental",
  earth: "Earth Elemental",
  fire: "Fire Elemental",
  man: "Man Spirit",
  toxic: "Toxic Spirit",
});

const person = (actor) => actor?.type === "contact" || actor?.type === "follower";
const summoned = (actor) => actor?.type === "spirit" || actor?.type === "critter";
const byName = (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

export function sr2ControllerId(actor) {
  if (person(actor)) return actor.system?.details?.leaderId || "";
  if (summoned(actor)) return actor.system?.summonerId || "";
  return "";
}

export function sr2VisibleConnection(actor, user = game.user) {
  if (!actor) return false;
  if (user?.isGM || actor.isOwner) return true;
  if (actor.visible === false) return false;
  const level = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.LIMITED ?? 1;
  if (typeof actor.testUserPermission === "function") return actor.testUserPermission(user, level);
  if (actor.ownership) return (actor.ownership[user?.id] ?? actor.ownership.default ?? 0) >= level;
  return actor.visible !== false;
}

function validController(type, candidate) {
  return (
    candidate?.type === "character" || (["spirit", "critter"].includes(type) && person(candidate))
  );
}

export function sr2ControllerOptions(type) {
  const candidates =
    game.actors?.filter?.((actor) => validController(type, actor) && sr2VisibleConnection(actor)) ??
    [];
  const labels = new Set();
  const duplicates = new Set();
  for (const { name } of candidates) {
    if (labels.has(name)) duplicates.add(name);
    labels.add(name);
  }
  return candidates
    .map(({ name, id }) => ({
      id,
      name: duplicates.has(name) ? `${name} · ${id}` : name,
    }))
    .sort(byName);
}

export function sr2ControllerView(actor) {
  if (!person(actor) && !summoned(actor)) return null;
  const id = sr2ControllerId(actor);
  const options = sr2ControllerOptions(actor.type);
  const current = options.find((candidate) => candidate.id === id);
  return {
    id,
    options,
    linked: Boolean(current),
    missing: Boolean(id && !current),
    label: actor.type === "critter" ? "Handler" : summoned(actor) ? "Summoner" : "Leader",
  };
}

export function sr2ValidateConnection(actor, patch) {
  const field = person(actor) ? "system.details.leaderId" : "system.summonerId";
  if (!Object.hasOwn(patch, field)) return true;
  const id = patch[field];
  if (!id || id === sr2ControllerId(actor)) return true;
  const controller = game.actors?.get(id);
  if (validController(actor.type, controller) && sr2VisibleConnection(controller)) return true;
  ui.notifications.warn("The selected actor is no longer available. Choose another link.");
  return false;
}

export function sr2LinkedActors(actor) {
  const leaderContacts = [],
    leaderGangMembers = [],
    leaderFollowers = [],
    companions = [];
  const contacts = [];
  let followerCount = 0;
  const linked =
    game.actors?.filter?.((child) => actor.id && sr2ControllerId(child) === actor.id) ?? [];
  for (const child of linked) {
    const row = { id: child.id, name: child.name, type: child.type };
    const visible = sr2VisibleConnection(child);
    if (child.type === "contact") {
      const data = {
        id: child.id,
        contactLevel: sr2NormalizeContactLevel(child.system.details.contactLevel),
        sort: Number(child.sort) || 0,
      };
      contacts.push(data);
      if (visible) leaderContacts.push({ ...row, ...data });
    } else if (child.type === "follower") {
      const archetype = child.system.details.archetype;
      const gang = ["gangMember", "tribesman"].includes(archetype);
      if (!gang) followerCount++;
      if (visible) (gang ? leaderGangMembers : leaderFollowers).push({ ...row, archetype });
    } else if (visible) {
      const spirit = child.type === "spirit";
      const canRead =
        game.user?.isGM ||
        child.isOwner ||
        (child.testUserPermission?.(game.user, "OBSERVER") ?? !child.limited);
      companions.push({
        ...row,
        spirit,
        canRead,
        label: spirit ? "Spirit" : "Critter",
        ...(canRead
          ? { force: child.system.attributes?.force?.value, services: child.system.services }
          : {}),
      });
    }
  }
  // Limits and creation costs include all links, even if a player cannot open
  // one of the documents. Keep private names out of the display rows.
  return {
    contacts,
    followerCount,
    leaderContacts: leaderContacts.sort(byName),
    leaderGangMembers: leaderGangMembers.sort(byName),
    leaderFollowers: leaderFollowers.sort(byName),
    companions: companions.sort(byName),
  };
}

export function sr2OpenLinkedActor(event) {
  event.preventDefault();
  const { actorId, leaderId } = event.currentTarget.dataset;
  const actor = game.actors?.get(actorId || leaderId);
  if (!sr2VisibleConnection(actor)) return ui.notifications.warn("Linked actor unavailable.");
  return actor.sheet?.render(true);
}
