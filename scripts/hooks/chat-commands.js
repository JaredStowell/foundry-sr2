const SR2_CHAT_COMMAND_HOOKS_KEY = "__sr2ChatCommandHooksInstalled";
const SR2_RTN_COMMAND_REGEX = /^\/rtn(?:\s|$)/i;
const SR2_RTN_CHAT_COMMAND_REGEX = /^(\/rtn)(?:\s+([^]*))?$/i;
const SR2_RTN_USAGE = "Usage: /rtn <diceFormula> <targetNumber> (example: /rtn 1d6+4 5)";

function sr2EscapeHtml(value) {
  const escapeHTML = globalThis.foundry?.utils?.escapeHTML;
  if (typeof escapeHTML === "function") return escapeHTML(String(value ?? ""));
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function sr2ParseRtnCommand(messageText) {
  const content = String(messageText ?? "").trim();
  if (!SR2_RTN_COMMAND_REGEX.test(content)) return null;

  const args = content.replace(/^\/rtn/i, "").trim();
  if (!args) return { error: SR2_RTN_USAGE };

  const match = args.match(/^(.+)\s+(-?\d+)$/);
  if (!match) return { error: SR2_RTN_USAGE };

  const input = match[1].trim();
  const targetNumber = Number.parseInt(match[2], 10);

  if (!input || /[\r\n]/.test(args)) return { error: SR2_RTN_USAGE };
  if (!Number.isSafeInteger(targetNumber) || targetNumber < 2)
    return { error: "Use a whole target number of 2 or higher." };

  // A bare count used to go to Roll as a constant, producing no dice and zero successes.
  const formula = /^\d+$/.test(input) ? `${input}d6` : input;
  const pool = formula.match(/^(\d+)d6$/i);
  if (pool && (Number(pool[1]) < 1 || Number(pool[1]) > 999))
    return { error: "Use a pool of 1 to 999 dice." };
  return { formula, targetNumber };
}

function sr2GetRollResultValue(result) {
  if (typeof result === "number") return result;
  if (!result || typeof result !== "object") return null;
  if (result.active === false || result.discarded === true) return null;

  const value = Number(result.result ?? result.value ?? result.total);
  return Number.isFinite(value) ? value : null;
}

export function sr2CountRtnSuccesses(roll, targetNumber) {
  const diceTerms = Array.isArray(roll?.dice) ? roll.dice : [];
  let successes = 0;

  for (const die of diceTerms) {
    const results = Array.isArray(die?.results) ? die.results : [];
    for (const result of results) {
      const value = sr2GetRollResultValue(result);
      if (value !== null && value >= targetNumber) successes++;
    }
  }

  return successes;
}

function sr2GetRtnCommandMessageText(match) {
  const first = Array.isArray(match) ? match[0] : match;
  const text = String((Array.isArray(first) ? first[0] : first) ?? "").trim();
  return SR2_RTN_COMMAND_REGEX.test(text) ? text : `/rtn ${text}`;
}

export async function sr2ExecuteRtnCommand(parsedCommand, chatData = {}, createOptions = {}) {
  const { formula, targetNumber } = parsedCommand;

  try {
    const RollClass = globalThis.foundry?.dice?.Roll ?? globalThis.Roll;
    const Messages = globalThis.foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    // One term per original die keeps its exploding sixes together. One chain can
    // contribute at most one success. Leave explicit Foundry formulas untouched.
    const pool = targetNumber > 6 && formula.match(/^(\d*)d6$/i);
    const count = pool ? Number(pool[1] || 1) : 0;
    if (pool && (count < 1 || count > 999)) throw new RangeError("Invalid dice count");
    const expression = pool ? Array(count).fill("1d6x6").join(" + ") : formula;
    const roll = new RollClass(expression);
    await roll.evaluate();
    if (!roll.dice?.length) {
      ui.notifications.warn(SR2_RTN_USAGE);
      return;
    }

    const total = Number(roll.total) || 0;
    const successes = pool
      ? roll.dice.filter((die) => die.total >= targetNumber).length
      : sr2CountRtnSuccesses(roll, targetNumber);
    const success = successes > 0;
    const outcome = `${successes} success${successes === 1 ? "" : "es"}`;

    const speaker = chatData?.speaker ?? Messages?.getSpeaker?.() ?? { alias: game?.user?.name };
    const speakerToken =
      speaker?.scene && speaker?.token
        ? game.scenes?.get(speaker.scene)?.tokens?.get(speaker.token)
        : null;
    const safeFormula = sr2EscapeHtml(formula);

    const messageData = {
      speaker,
      ...(chatData.whisper ? { whisper: chatData.whisper } : {}),
      ...(chatData.blind ? { blind: true } : {}),
      flavor: `
        <div class="sr2-rtn-result">
          <h3>Target Number Roll</h3>
          <p><strong>Formula:</strong> <code>${safeFormula}</code></p>
          <p><strong>Target Number:</strong> ${targetNumber}</p>
          <p><strong>Outcome:</strong> ${outcome}</p>
        </div>
      `,
      flags: {
        shadowrun2e: {
          rtn: {
            formula,
            targetNumber,
            total,
            successes,
            success,
            ...(speakerToken?.actor?.uuid ? { actorUuid: speakerToken.actor.uuid } : {}),
          },
        },
      },
    };
    const messageMode = createOptions.messageMode ?? chatData.messageMode;
    await roll.toMessage(messageData, messageMode ? { messageMode } : {});
  } catch (error) {
    console.error("SR2E | /rtn command failed", error);
    ui.notifications.error(`Failed to roll /rtn command: ${sr2EscapeHtml(formula)}`);
  }
}

function sr2RunRtn(text, chatData, createOptions) {
  if (/^\/rtn$/i.test(text.trim()) && typeof globalThis.Dialog === "function") {
    new Dialog(
      {
        title: "Target Number Roll",
        content: `<div class="form-group"><label>Dice count or formula
          <input name="formula" type="text" value="6d6" autocomplete="off"></label></div>
        <div class="form-group"><label>Target number
          <input name="tn" type="number" min="2" step="1" value="4"></label></div>
        <p>Next time, type <code>/rtn 6 4</code> or <code>/rtn 6d6 4</code>.</p>`,
        buttons: {
          roll: {
            label: "Roll",
            callback: (html) => {
              const formula = html.find('[name="formula"]').val();
              const tn = html.find('[name="tn"]').val();
              const parsed = sr2ParseRtnCommand(`/rtn ${formula} ${tn}`);
              if (parsed.error) return ui.notifications.warn(parsed.error);
              return sr2ExecuteRtnCommand(parsed, chatData, createOptions);
            },
          },
          cancel: { label: "Cancel" },
        },
        default: "roll",
      },
      { classes: ["dialog", "sr2-dialog"] },
    ).render(true);
    return;
  }
  const parsed = sr2ParseRtnCommand(text);
  if (parsed.error) return ui.notifications.warn(parsed.error);
  return sr2ExecuteRtnCommand(parsed, chatData, createOptions);
}

export async function sr2HandleRtnChatCommand(command, match, chatData = {}, createOptions = {}) {
  await sr2RunRtn(sr2GetRtnCommandMessageText(match), chatData, createOptions);
  return false;
}

export function sr2HandleRtnChatMessage(chatLog, messageText, chatData) {
  const text = String(messageText ?? "").trim();
  if (!SR2_RTN_COMMAND_REGEX.test(text)) return true;
  // Hooks.call checks the return value synchronously. Never return the roll promise here.
  void sr2RunRtn(text, chatData);
  return false;
}

export function sr2RegisterRtnChatCommand() {
  const commands =
    globalThis.foundry?.applications?.sidebar?.tabs?.ChatLog?.CHAT_COMMANDS ??
    globalThis.ui?.chat?.constructor?.CHAT_COMMANDS ??
    globalThis.ChatLog?.CHAT_COMMANDS;
  if (!commands) return false;

  commands.rtn = {
    rgx: SR2_RTN_CHAT_COMMAND_REGEX,
    fn: sr2HandleRtnChatCommand,
    isRoll: true,
  };
  return true;
}

export function registerChatCommandHooks() {
  if (globalThis[SR2_CHAT_COMMAND_HOOKS_KEY]) return;
  globalThis[SR2_CHAT_COMMAND_HOOKS_KEY] = true;
  if (sr2RegisterRtnChatCommand()) return;
  Hooks.on("chatMessage", sr2HandleRtnChatMessage);
}
