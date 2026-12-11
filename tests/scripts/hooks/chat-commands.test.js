import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  registerChatCommandHooks,
  sr2CountRtnSuccesses,
  sr2HandleRtnChatMessage,
  sr2ParseRtnCommand,
} from "../../../scripts/hooks/chat-commands.js";

beforeEach(() => {
  Hooks.__reset();
  Hooks.on.mockClear();
  ui.notifications.warn.mockClear();
  ui.notifications.error.mockClear();
  delete globalThis.__sr2ChatCommandHooksInstalled;
  delete globalThis.ChatLog;
  delete globalThis.Roll;
  globalThis.ChatMessage = {
    getSpeaker: vi.fn(() => ({ alias: "GM" })),
  };
});

describe("registerChatCommandHooks", () => {
  it("registers /rtn with Foundry 14 chat commands only once", () => {
    globalThis.ChatLog = { CHAT_COMMANDS: {} };

    registerChatCommandHooks();
    registerChatCommandHooks();

    expect(Hooks.on).not.toHaveBeenCalled();
    expect(globalThis.ChatLog.CHAT_COMMANDS.rtn).toEqual({
      rgx: expect.any(RegExp),
      fn: expect.any(Function),
      isRoll: true,
    });
  });

  it("falls back to the legacy chatMessage hook only once", () => {
    registerChatCommandHooks();
    registerChatCommandHooks();
    expect(Hooks.on).toHaveBeenCalledTimes(1);
    expect(Hooks.__get("chatMessage")).toHaveLength(1);
  });

  it("uses the v14 namespaced registry even if the legacy ChatLog global still exists", () => {
    const registry = {};
    globalThis.ChatLog = {};
    foundry.applications = { sidebar: { tabs: { ChatLog: { CHAT_COMMANDS: registry } } } };
    registerChatCommandHooks();
    expect(registry.rtn.fn).toBeTypeOf("function");
    expect(Hooks.on).not.toHaveBeenCalled();
    delete foundry.applications;
  });

  it("handles /rtn through the Foundry 14 chat command callback", async () => {
    const evaluate = vi.fn().mockResolvedValue(undefined);
    const toMessage = vi.fn().mockResolvedValue(undefined);

    globalThis.ChatLog = { CHAT_COMMANDS: {} };
    globalThis.Roll = vi.fn((formula) => ({
      formula,
      total: 8,
      dice: [
        {
          results: [{ result: 2 }, { result: 5 }, { result: 6 }],
        },
      ],
      evaluate,
      toMessage,
    }));

    registerChatCommandHooks();

    const handled = await globalThis.ChatLog.CHAT_COMMANDS.rtn.fn(
      "rtn",
      ["/rtn 1d6+4 5", "1d6+4 5"],
      { speaker: { alias: "User" } },
      {},
    );

    expect(handled).toBe(false);
    expect(globalThis.Roll).toHaveBeenCalledWith("1d6+4");
    expect(evaluate).toHaveBeenCalledWith();
    expect(toMessage).toHaveBeenCalledTimes(1);
  });
});

describe("sr2ParseRtnCommand", () => {
  it("returns null for non-/rtn chat messages", () => {
    expect(sr2ParseRtnCommand("/roll 1d6")).toBeNull();
  });

  it("parses formula and target number from /rtn command", () => {
    expect(sr2ParseRtnCommand("/rtn 1d6+4 5")).toEqual({
      formula: "1d6+4",
      targetNumber: 5,
    });
  });

  it("accepts formulas with spaces by using the last token as target number", () => {
    expect(sr2ParseRtnCommand("/rtn 2d6 + 3 7")).toEqual({
      formula: "2d6 + 3",
      targetNumber: 7,
    });
  });

  it("returns usage error for malformed /rtn command", () => {
    expect(sr2ParseRtnCommand("/rtn 1d6+4")).toEqual({
      error: "Usage: /rtn <diceFormula> <targetNumber> (example: /rtn 1d6+4 5)",
    });
  });
});

describe("sr2HandleRtnChatMessage", () => {
  it("passes through non-/rtn chat messages", () => {
    expect(sr2HandleRtnChatMessage({}, "hello world", {})).toBe(true);
  });

  it("warns and blocks malformed /rtn command", () => {
    expect(sr2HandleRtnChatMessage({}, "/rtn", {})).toBe(false);
    expect(ui.notifications.warn).toHaveBeenCalledWith(
      "Usage: /rtn <diceFormula> <targetNumber> (example: /rtn 1d6+4 5)",
    );
  });

  it("rolls and sends a result message for valid /rtn command", async () => {
    const evaluate = vi.fn().mockResolvedValue(undefined);
    const toMessage = vi.fn().mockResolvedValue(undefined);

    globalThis.Roll = vi.fn((formula) => ({
      formula,
      total: 8,
      dice: [
        {
          results: [{ result: 2 }, { result: 5 }, { result: 6 }],
        },
      ],
      evaluate,
      toMessage,
    }));

    const handled = sr2HandleRtnChatMessage({}, "/rtn 1d6+4 5", { speaker: { alias: "User" } });
    expect(handled).toBe(false);

    await vi.waitFor(() => {
      expect(globalThis.Roll).toHaveBeenCalledWith("1d6+4");
      expect(evaluate).toHaveBeenCalledWith();
      expect(toMessage).toHaveBeenCalledTimes(1);
    });

    const [{ flavor, flags }] = toMessage.mock.calls[0];
    expect(flavor).toContain("Target Number Roll");
    expect(flavor).toContain("Target Number:</strong> 5");
    expect(flavor).toContain("Outcome:</strong> 2 successes");
    expect(flags.shadowrun2e.rtn).toEqual({
      formula: "1d6+4",
      targetNumber: 5,
      total: 8,
      successes: 2,
      success: true,
    });
  });

  it("reports errors when formula cannot be rolled", async () => {
    globalThis.Roll = vi.fn(() => {
      throw new Error("bad formula");
    });

    const handled = sr2HandleRtnChatMessage({}, "/rtn this-is-bad 4", {});
    expect(handled).toBe(false);

    await vi.waitFor(() => {
      expect(ui.notifications.error).toHaveBeenCalledWith(
        "Failed to roll /rtn command: this-is-bad",
      );
    });
  });
});

describe("sr2CountRtnSuccesses", () => {
  it("counts active die results greater than or equal to the target number", () => {
    expect(
      sr2CountRtnSuccesses(
        {
          dice: [
            {
              results: [{ result: 4 }, { result: 5 }, { result: 6 }, { result: 8, active: false }],
            },
          ],
        },
        5,
      ),
    ).toBe(2);
  });
});

describe("chat input through the registered expression and handler", () => {
  async function dispatch(text, dice, options = {}) {
    const registry = {};
    const toMessage = vi.fn();
    const Roll = vi.fn(() => ({ evaluate: vi.fn(), dice, total: 15, toMessage }));
    const prior = { ...foundry };
    try {
      foundry.dice = { Roll };
      foundry.applications = { sidebar: { tabs: { ChatLog: { CHAT_COMMANDS: registry } } } };
      registerChatCommandHooks();
      const { rgx, fn } = registry.rtn;
      expect(rgx.test("/rtnother 6 4")).toBe(false);
      const match = text.match(rgx);
      expect(match).not.toBeNull();
      const speaker = { alias: "Player", token: "one", actor: "runner" };
      expect(await fn("rtn", match, { speaker }, options)).toBe(false);
      return { Roll, toMessage, speaker };
    } finally {
      foundry.dice = prior.dice;
      foundry.applications = prior.applications;
    }
  }

  it.each(["/rtn 3 4", "/RTN 3d6 4"])(
    "rolls %s once, retaining speaker and message mode",
    async (text) => {
      const { Roll, toMessage, speaker } = await dispatch(
        text,
        [{ results: [{ result: 4 }, { result: 5 }, { result: 6, discarded: true }] }],
        { messageMode: "blind" },
      );
      expect(Roll).toHaveBeenCalledWith("3d6");
      expect(toMessage).toHaveBeenCalledTimes(1);
      expect(toMessage).toHaveBeenCalledWith(expect.objectContaining({ speaker }), {
        messageMode: "blind",
      });
      expect(toMessage.mock.calls[0][0].flags.shadowrun2e.rtn.successes).toBe(2);
    },
  );

  it("counts a chain of sixes as one die and never adds separate dice to reach a high TN", async () => {
    const { Roll, toMessage } = await dispatch("/rtn 3d6 10", [
      { total: 14 },
      { total: 8 },
      { total: 5 },
    ]);
    expect(Roll).toHaveBeenCalledWith("1d6x6 + 1d6x6 + 1d6x6");
    expect(toMessage.mock.calls[0][0].flags.shadowrun2e.rtn).toMatchObject({
      formula: "3d6",
      targetNumber: 10,
      successes: 1,
    });
  });

  it("opens a prompt for a bare command and waits for Roll", async () => {
    let config;
    vi.stubGlobal(
      "Dialog",
      class {
        constructor(data) {
          config = data;
        }
        render() {}
      },
    );
    try {
      const { toMessage } = await dispatch("/rtn", [{ results: [6, 5] }]);
      expect(toMessage).not.toHaveBeenCalled();
      globalThis.Roll = vi.fn(() => ({
        evaluate: vi.fn(),
        dice: [{ results: [6, 5] }],
        toMessage,
      }));
      await config.buttons.roll.callback({
        find: (sel) => ({ val: () => (sel.includes("formula") ? "2" : "5") }),
      });
      expect(toMessage).toHaveBeenCalledTimes(1);
      expect(toMessage.mock.calls[0][0].flags.shadowrun2e.rtn.successes).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(["/rtn 0 4", "/rtn 1000000 9", "/rtn 2d6 1", "/rtn 2d6 nope"])(
    "rejects %s without posting",
    async (text) => {
      const { Roll, toMessage } = await dispatch(text, []);
      expect(Roll).not.toHaveBeenCalled();
      expect(toMessage).not.toHaveBeenCalled();
      expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
    },
  );

  it("reports a formula with no dice rather than returning a misleading 0", async () => {
    const { toMessage } = await dispatch("/rtn 2 + 3 4", []);
    expect(toMessage).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
  });
});
