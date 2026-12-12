import { it, afterEach, vi, expect } from "vitest";
import { registerOperationHooks } from "../../../scripts/hooks/operation.js";
afterEach(() => vi.unstubAllGlobals());

it("refreshes linked operators and independent tokens only for relevant updates", () => {
  const make = (deckId) => ({
    system: { operation: { deckId } },
    reset: vi.fn(),
    render: vi.fn(),
    update: vi.fn(),
  });
  const [owner, other, copy] = [make("d"), make("other"), make("d")];
  const deck = { id: "d", type: "cyberdeck" };
  const hooks = {};
  const bind = (event, fn) => (hooks[event] ??= []).push(fn);
  const run = (event, ...args) => hooks[event]?.forEach((fn) => fn(...args));
  vi.stubGlobal("Hooks", { on: bind, once: bind, callAll: vi.fn(run) });
  vi.stubGlobal("canvas", {
    tokens: { placeables: [{ actor: Object.assign(copy, { isToken: true }) }, { actor: owner }] },
  });
  vi.stubGlobal("game", { actors: { contents: [deck, owner, other] } });
  registerOperationHooks();
  registerOperationHooks();
  run("updateActor", deck, { system: { memory: { used: 40 } } });
  expect(owner.reset).not.toHaveBeenCalled();
  run("updateActor", deck, { system: { responseIncrease: 1 } });
  expect(owner.reset).toHaveBeenCalledOnce();
  expect(copy.reset).toHaveBeenCalledOnce();
  expect(other.reset).not.toHaveBeenCalled();
  expect(Hooks.callAll).toHaveBeenCalledWith("sr2OperationChanged", owner);
  run("deleteActor", deck);
  expect(owner.render).toHaveBeenCalledTimes(2);
  expect(owner.update).not.toHaveBeenCalled();
  run("canvasReady");
  expect(copy.reset).toHaveBeenCalledTimes(3);
});
