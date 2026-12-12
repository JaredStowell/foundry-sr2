// Structured roll data travels with the original chat card and inherits its visibility.
// Keep sheet state, private notes and item IDs out of this payload.
const short = (text, length = 120) =>
  String(text ?? "")
    .trim()
    .slice(0, length);
const sources = {
  base: "Base",
  combat: "Combat",
  hacking: "Hacking",
  control: "Control",
  task: "Task",
  spell: "Magic",
  astral: "Astral",
  karma: "Karma",
  additional: "Additional",
};

function sourceLabel(key) {
  if (Object.hasOwn(sources, key)) return sources[key];
  if (String(key).startsWith("focus-specific-")) return "Specific focus";
  if (String(key).startsWith("focus-category-")) return "Category focus";
  if (String(key).startsWith("focus-spirit-")) return "Spirit focus";
  return "Other";
}

export function sr2RollFlags(actor, title, result, context = {}) {
  const counts = new Map();
  for (const die of result.diceResults) {
    const source = sourceLabel(die.source);
    counts.set(source, (counts.get(source) ?? 0) + 1);
  }
  return {
    shadowrun2e: {
      roll: {
        actorUuid: short(actor.uuid),
        title: short(context.title || title),
        dicePool: result.dicePool,
        targetNumber: result.targetNumber,
        successes: result.successes,
        ones: result.ones,
        critical: result.isCriticalFailure,
        spentPool: result.diceResults.some(
          (die) => die.source && !["base", "additional"].includes(die.source),
        ),
        sources: Array.from(counts, ([name, count]) => `${name} ${count}`).join(" + "),
        dice: result.diceResults
          .slice(0, 50)
          .map((d) => d.results.join("+"))
          .join(", ")
          .slice(0, 400),
        adjustment: short(context.adjustment),
        modifiers: (context.modifierDetails ?? []).slice(0, 20).map((line) => short(line)),
      },
    },
  };
}

export function sr2ActionFlags(actor, title, outcome) {
  return {
    shadowrun2e: {
      action: { actorUuid: short(actor?.uuid), title: short(title), outcome: short(outcome, 240) },
    },
  };
}

function successCount(n) {
  return `${n} success${n === 1 ? "" : "es"}`;
}

// Read through the current ChatMessage on every view and export. No copies of chat
// text or private rolls are kept in the local change history.
export function sr2MessageEvent(message) {
  if (message?.visible !== true || message.isContentVisible !== true) return null;
  const { roll, rtn, action } = message.flags?.shadowrun2e ?? {};
  const native = message.rolls ?? [];
  if (!roll && !rtn && !action && !native.length) return null;
  const speaker = message.speaker ?? {};
  const tokenUuid =
    speaker.scene && speaker.token ? `Scene.${speaker.scene}.Token.${speaker.token}` : "";
  const actorUuid =
    roll?.actorUuid ||
    rtn?.actorUuid ||
    action?.actorUuid ||
    message.speakerActor?.uuid ||
    (speaker.actor && !speaker.token ? `Actor.${speaker.actor}` : "");
  const row = {
    id: `chat-${message.id}`,
    time: Number.isFinite(message.timestamp) ? message.timestamp : 0,
    kind: "Rolls",
    userId: message.author?.id ?? message.user?.id ?? message.user,
    subject: short(speaker.alias) || "Chat",
    actorUuid: short(actorUuid),
    tokenUuid,
    documentUuid: message.uuid,
    details: [],
  };

  if (roll) {
    row.title = short(roll.title) || "Dice roll";
    row.summary = `${Number(roll.dicePool)} dice · TN ${Number(roll.targetNumber)} · ${successCount(Number(roll.successes))}`;
    if (roll.critical) row.summary += " · Critical failure";
    row.details.push(short(roll.sources, 300), `Ones ${Number(roll.ones)}`);
    if (roll.dice)
      row.details.push(
        `${roll.dicePool > 50 ? "First 50 dice" : "Dice"}  ${short(roll.dice, 400)}`,
      );
    if (roll.adjustment) row.details.push(short(roll.adjustment));
    if (Array.isArray(roll.modifiers)) {
      for (const line of roll.modifiers.slice(0, 20)) row.details.push(short(line));
    }
  } else if (rtn) {
    row.title = `/rtn ${short(rtn.formula)} ${Number(rtn.targetNumber)}`;
    row.summary = `${successCount(Number(rtn.successes))} · Total ${Number(rtn.total)}`;
  } else if (action) {
    row.kind = "Actions";
    row.title = short(action.title);
    row.summary = short(action.outcome, 240);
  } else {
    row.title = message.flags?.core?.initiativeRoll ? "Initiative" : "Foundry roll";
    row.summary = native
      .slice(0, 6)
      .map((r) => `${short(r.formula, 70)} = ${Number(r.total)}`)
      .join(" · ");
  }
  if (native.length) {
    const faces = native.slice(0, 6).flatMap((r) =>
      (r.dice ?? []).slice(0, 50).flatMap((d) =>
        (d.results ?? [])
          .slice(0, 50)
          .filter((v) => v.active !== false && !v.discarded)
          .map((v) => Number(v.result)),
      ),
    );
    if (faces.length)
      row.details.push(
        `Active dice  ${faces.slice(0, 50).join(", ")}${faces.length > 50 ? " …" : ""}`,
      );
  }
  if (message.blind || message.whisper?.length) row.details.push("Restricted chat message");
  return row;
}
