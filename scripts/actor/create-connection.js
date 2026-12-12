import { sr2AreContactLevelsEnabled } from "../actor-creation.js";
import { sr2ConnectionChoices, sr2ConnectionName } from "./connection-templates.js";
import { SR2_SPIRIT_TYPES, sr2ControllerId } from "./connections.js";
import { sr2IsCurrentActor, sr2QueueActorEdit } from "./document-writes.js";
import { sr2AuditIssue } from "../audit/history.js";

const labels = {
  contact: "Contact",
  follower: "Follower",
  spirit: "Spirit",
  critter: "Critter",
  ic: "IC",
};
const gangTypes = new Set(["gangMember", "tribesman"]);

function documentClass() {
  return CONFIG.Actor.documentClass ?? Actor;
}

function canCreate(actor, controller) {
  if (!sr2IsCurrentActor(actor) || !controller || controller !== game.actors.get(actor.id)) {
    ui.notifications.warn("The actor changed. Reopen the sheet before creating a connection.");
    return false;
  }
  if (actor.isOwner === false || controller.isOwner === false) {
    ui.notifications.warn("Only an owner or the GM can add a connection here.");
    return false;
  }
  if (documentClass().canUserCreate?.(game.user) === false) {
    ui.notifications.warn("Ask the GM to create this actor or allow actor creation for your role.");
    return false;
  }
  return true;
}

function readFields(html, type, controller, choices) {
  const value = (key) => String(html.find(`[name="${key}"]`).val() ?? "").trim();
  const system = {};
  let name = value("name") || labels[type];
  if (type === "contact" || type === "follower") {
    const archetype = value("archetype");
    if (archetype && !Object.hasOwn(choices, archetype)) throw new Error("Unknown template");
    const details = { leaderId: controller.id, archetype };
    if (type === "contact") details.contactLevel = Number(value("level")) || 1;
    system.details = details;
    if (type === "follower" || !value("name"))
      name = sr2ConnectionName(type, choices[archetype], controller.name);
  } else if (type === "spirit" || type === "critter") {
    system.summonerId = controller.id;
    system.spiritType = value("spiritType");
    if (type === "spirit") {
      const force = Number(value("force"));
      const services = Number(value("services"));
      if (
        !Number.isInteger(force) ||
        force < 1 ||
        force > 12 ||
        !value("services") ||
        !Number.isInteger(services) ||
        services < 0 ||
        services > 20
      ) {
        ui.notifications.warn("Enter Force from 1 to 12 and services from 0 to 20.");
        return null;
      }
      system.spiritForm = value("spiritForm") === "astral" ? "astral" : "manifest";
      system.attributes = { force: { value: force } };
      system.services = services;
    }
  }
  return { type, name, system };
}

const open = new WeakMap();

// A dialog belongs to this sheet and captures its actual controller, never
// whichever global Create Actor window happens to render next.
export async function sr2OpenConnectionDialog(actor, type, archetype = "") {
  const controller = game.actors.get(actor.id);
  if (!Object.hasOwn(labels, type) || !canCreate(actor, controller)) return;
  if (open.has(actor)) return open.get(actor)?.bringToTop?.();
  open.set(actor, null);
  try {
    const gang = gangTypes.has(archetype);
    const templates = sr2ConnectionChoices(type);
    const choices = Object.entries(templates)
      .filter(([key]) => type !== "follower" || gangTypes.has(key) === gang)
      .map(([key, template]) => ({ key, label: template.label, selected: key === archetype }));
    const label = labels[type];
    const content = await renderTemplate(
      "systems/shadowrun2e/templates/apps/create-connection.html",
      {
        label,
        choices,
        gang,
        fromToken: actor.isToken,
        controllerName: controller.name,
        controllerLabel: type === "spirit" ? "Summoner" : type === "critter" ? "Handler" : "Leader",
        person: type === "contact" || type === "follower",
        follower: type === "follower",
        levels: type === "contact" && sr2AreContactLevelsEnabled(),
        spirit: type === "spirit",
        critter: type === "critter",
        ic: type === "ic",
        spiritTypes: SR2_SPIRIT_TYPES,
      },
    );
    let submitting = false;
    const create = async (html) => {
      if (submitting) return;
      submitting = true;
      try {
        const data = readFields(html, type, controller, templates);
        if (!data) return;
        const created = await sr2QueueActorEdit(controller, async () => {
          if (!canCreate(actor, controller)) return false;
          return documentClass().create(data, { renderSheet: false });
        });
        if (created === false) return;
        if (!created || (type !== "ic" && sr2ControllerId(created) !== controller.id)) {
          const message = created
            ? "Check the actor link before adding another."
            : "Creation was not confirmed.";
          ui.notifications.warn(message);
          sr2AuditIssue(controller, `${label} creation`, message);
        }
        if (created) created.sheet?.render(true);
        return created;
      } catch (error) {
        console.warn("SR2E | Could not confirm actor creation", error);
        const message = "Check the Actors directory before trying again.";
        sr2AuditIssue(controller, `${label} creation`, message);
        ui.notifications.error(message);
      } finally {
        submitting = false;
      }
    };
    const dialog = new Dialog(
      {
        title: `Add ${label}`,
        content,
        buttons: {
          create: { label: `Create ${label}`, callback: create },
          cancel: { label: "Cancel" },
        },
        default: "create",
        render: (html) => {
          const name = html.find('[name="name"]');
          const choice = html.find('[name="archetype"]');
          const suggest = () => {
            const template = templates[choice.val()];
            if (type === "follower") name.val(sr2ConnectionName(type, template, controller.name));
            else if (type === "contact")
              name.attr("placeholder", sr2ConnectionName(type, template, controller.name));
          };
          choice.on("change", suggest);
          suggest();
        },
        close: () => {
          if (open.get(actor) === dialog) open.delete(actor);
        },
      },
      { classes: ["dialog", "sr2-dialog"], width: 440 },
    );
    open.set(actor, dialog);
    return dialog.render(true);
  } catch (error) {
    open.delete(actor);
    console.warn("SR2E | Could not open connection dialog", error);
    ui.notifications.error(
      "Unable to open the creation form. Check actor permissions and reload the system.",
    );
  }
}
