import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SR2DataImporter } from "../../scripts/data-importer.js";

let pack, documents;
beforeEach(() => {
  pack = {
    collection: "shadowrun2e.skills",
    locked: true,
    configure: vi.fn(),
    getDocuments: async () => [{ id: "original" }],
  };
  documents = {
    createDocuments: vi.fn(async (data) =>
      data.map((entry, i) => ({ id: "replacement" + i, ...entry })),
    ),
    deleteDocuments: vi.fn(async (ids) => ids.map((id) => ({ id }))),
  };
  vi.stubGlobal("game", { ...game, packs: { get: () => pack } });
  vi.stubGlobal("Actor", documents);
  vi.stubGlobal("Item", documents);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path) => ({
      ok: true,
      json: async () => JSON.parse(readFileSync(path.replace("/systems/shadowrun2e/", ""), "utf8")),
    })),
  );
  ui.notifications.info.mockClear();
});
afterEach(() => vi.unstubAllGlobals());
it("prepares all twelve catalog replacements and confirms creation before removing old entries", async () => {
  await SR2DataImporter.importAllData();
  expect(documents.createDocuments).toHaveBeenCalledTimes(12);
  expect(documents.deleteDocuments).toHaveBeenCalledTimes(12);
  for (let i = 0; i < 12; i++) {
    expect(documents.createDocuments.mock.invocationCallOrder[i]).toBeLessThan(
      documents.deleteDocuments.mock.invocationCallOrder[i],
    );
    expect(documents.deleteDocuments.mock.calls[i][0]).toEqual(["original"]);
  }
  expect(pack.configure).toHaveBeenCalledTimes(24);
  expect(pack.configure).toHaveBeenLastCalledWith({ locked: true });
});
it("retains the old pack on bad data, partial creation and failed updates", async () => {
  const replace = (data) => SR2DataImporter._replaceCompendiumDocuments(pack, data);
  await expect(replace([])).rejects.toThrow("invalid");
  await expect(replace([{ name: " " }])).rejects.toThrow("invalid");
  expect(pack.configure).not.toHaveBeenCalled();
  documents.createDocuments.mockResolvedValueOnce([{ id: "one" }]);
  await expect(replace([{ name: "A" }, { name: "B" }])).rejects.toThrow("Incomplete");
  expect(documents.deleteDocuments).toHaveBeenCalledWith(["one"], { pack: pack.collection });
  documents.createDocuments.mockRejectedValueOnce(new Error("canceled"));
  await expect(replace([{ name: "A" }])).rejects.toThrow("canceled");
  expect(documents.deleteDocuments).toHaveBeenCalledTimes(1);
  expect(pack.configure).toHaveBeenLastCalledWith({ locked: true });
  documents.deleteDocuments.mockResolvedValueOnce([]);
  await expect(replace([{ name: "A" }])).rejects.toThrow("duplicate");
});
it("never reports a successful world import after an unavailable source", async () => {
  fetch.mockResolvedValueOnce({ ok: false, status: 503 });
  await expect(SR2DataImporter.importAllData()).rejects.toThrow("cyberware");
  expect(documents.deleteDocuments).not.toHaveBeenCalled();
  expect(ui.notifications.info).not.toHaveBeenCalled();
});
