import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import vm from "node:vm";

// Execute released upstream code with small document fixtures; never modify an installed system or world.
export async function registerV12Contracts({ test, actor, source, behavior, dispatch, changeBuff, changeCondition, models, E, ID }) {
  const systemRoot = process.env.PF1_V12_SYSTEM
    ?? join(process.env.LOCALAPPDATA, "FoundryVTT/Data/systems/pf1");
  const foundryRoot = process.env.FOUNDRY_APP_DIRECTORY
    ?? join(process.env.LOCALAPPDATA, "Programs/Foundry Virtual Tabletop/resources/app");
  const system = JSON.parse(await readFile(join(systemRoot, "system.json"), "utf8"));
  const release = JSON.parse(await readFile(join(foundryRoot, "package.json"), "utf8"));
  assert.equal(system.version, "12.0", "Contract checks require released PF1 12.0 sources");
  assert.equal(release.release.generation, 14);
  const map = JSON.parse(await readFile(join(systemRoot, "pf1.mjs.map"), "utf8"));
  function pfSource(path) {
    const index = map.sources.findIndex(name => name.endsWith(`/module/${path}`));
    assert.ok(index >= 0 && map.sourcesContent[index], `PF1 source ${path} must exist`);
    return map.sourcesContent[index];
  }
  function method(code, name, prefix = "async ") {
    const match = code.match(new RegExp(`^  ${prefix}${name}\\([^\\n]*\\) \\{[\\s\\S]*?^  \\}`, "m"));
    assert.ok(match, `Upstream method ${name} must exist`);
    return match[0];
  }
  const actorCode = pfSource("documents/actor.mjs");
  const itemCode = pfSource("documents/item.mjs");
  const buffCode = pfSource("models/item/buff-model.mjs");
  const regionCode = await readFile(join(foundryRoot, "client/documents/region-behavior.mjs"), "utf8");
  const collectionCode = await readFile(join(foundryRoot, "client/documents/abstract/world-collection.mjs"), "utf8");
  const setProperty = (object, path, value) => {
    const parts = path.split(".");
    const key = parts.pop();
    for (const part of parts) object = object[part] ??= {};
    object[key] = value;
  };

  test("v12 imports discard modern and legacy trackers while preserving custom effects and buff settings", async () => {
    const a = actor();
    const s = source("Actor.source.Item.buff", {
      flags: { pf1: { container: "old-container", custom: true } },
      system: { active: true, duration: { units: "combat", end: "combat", start: 1 }, conditions: ["shaken"] },
      effects: [
        { _id: "modern", type: "buff", start: { time: 1, initiative: 99 } },
        { _id: "legacy", type: "base", flags: { pf1: { tracker: true } } },
        { _id: "custom", type: "base", statuses: ["invisible"] }
      ]
    });
    await changeBuff(a, "add", s.uuid);
    const data = a.created[0];
    assert.deepEqual(data.effects.map(e => e._id), ["custom"]);
    assert.deepEqual(data.system.duration, { units: "combat", end: "combat" });
    assert.deepEqual(data.system.conditions, ["shaken"]);
    assert.deepEqual(data.flags.pf1, { custom: true });
    assert.equal(s.toObject().effects.length, 3);
    assert.equal(s.toObject().system.duration.start, 1);
  });

  test("v12 handles buffs whose optional duration data is absent", async () => {
    const a = actor(), s = source("Item.optional", { system: {} });
    await changeBuff(a, "add", s.uuid);
    assert.equal(a.created[0].system.active, true);
    assert.equal(a.created[0].system.duration, undefined);
  });

  test("official PF1 12.0 condition methods preserve immunity, tracks and effect creation defaults", async () => {
    const methods = ["toggleCondition", "setCondition", "setConditions"].map(name => method(actorCode, name)).join(",\n");
    const context = {
      pf1: { ...pf1, documents: { ActiveEffectPF: {
        async fromStatusEffect(id) {
          const data = { statuses: [id] };
          return { statuses: new Set([id]), updateSource(changes) {
            for (const [key, value] of Object.entries(changes)) setProperty(data, key, value);
          }, toObject: () => structuredClone(data) };
        }
      } } },
      console: { ...console, warn() {} },
      foundry: { utils: { deepClone: structuredClone, getType: value => typeof value === "object" ? "Object" : typeof value } }
    };
    const a = Object.assign(actor(), vm.runInNewContext(`({${methods}})`, context));
    a.effects = [];
    a.getConditionImmunities = () => new Set(["shaken"]);
    a._conditionToggleNotify = () => {};
    a.createEmbeddedDocuments = async function(type, data) {
      assert.equal(type, "ActiveEffect");
      for (const entry of data) {
        assert.equal(entry.duration.expiry, null);
        assert.equal(entry.flags.pf1.autoDelete, true);
        this.effects.push({ id: entry.statuses[0], statuses: new Set(entry.statuses) });
        for (const id of entry.statuses) this.statuses.add(id);
      }
    };
    a.deleteEmbeddedDocuments = async function(type, ids) {
      assert.equal(type, "ActiveEffect");
      for (const id of ids) this.statuses.delete(id);
      this.effects = this.effects.filter(effect => !ids.includes(effect.id));
    };
    await changeCondition(a, "add", "shaken");
    assert.equal(a.statuses.has("shaken"), false);
    a.getConditionImmunities = () => new Set();
    await changeCondition(a, "add", "shaken");
    await changeCondition(a, "add", "frightened");
    assert.deepEqual([...a.statuses], ["frightened"]);
    await changeCondition(a, "toggle", "frightened");
    assert.equal(a.statuses.size, 0);
  });

  function nativeBuffModel() {
    class ActionItemModel {
      static metadata = {};
      async _augmentEffectData() {}
      _onCreate() {}
    }
    const context = {
      ActionItemModel,
      game, CONST: { ACTIVE_EFFECT_SHOW_ICON: { ALWAYS: 1, NEVER: 0 } },
      CONFIG: { time: { roundTime: 6 } },
      pf1: { utils: { internal: { callOldHook() {} } } }, Hooks: { callAll() {} },
      foundry: { utils: { setProperty } },
      RollPF: { async safeRoll(formula) { return { total: Number(formula) }; } }
    };
    const code = buffCode.replace(/^import .*;\r?\n/gm, "").replace("export class BuffModel", "class BuffModel");
    const BuffModel = vm.runInNewContext(`${code}\nBuffModel;`, context);
    return { BuffModel, context };
  }

  test("official PF1 12.0 ItemPF forwards activation through BuffModel with normal item updates", async () => {
    const { BuffModel } = nativeBuffModel();
    const methods = [method(itemCode, "isActive", "get "), method(itemCode, "setActive")].join("\n");
    const Item = vm.runInNewContext(`(class { ${methods} })`);
    const item = new Item();
    item.uuid = "Item.source"; item.type = "buff"; item.flags = {};
    item.system = new BuffModel();
    item.system.active = false; item.system.parent = item;
    const updates = [];
    item.update = async data => { updates.push({ ...data }); item.system.active = data["system.active"]; };
    const a = actor(); a.items.push(item);
    await changeBuff(a, "add", item.uuid);
    await changeBuff(a, "toggle", item.uuid);
    assert.deepEqual(updates, [{ "system.active": true }, { "system.active": false }]);
    assert.equal(item.isActive, false);
  });

  test("official PF1 12.0 generates fresh v14 tracker timing for rounds, turns and combat durations", async () => {
    const { BuffModel } = nativeBuffModel();
    const itemMethods = vm.runInNewContext(`({${method(itemCode, "getEffectData")}})`);
    const a = actor(); a.getCombatants = () => [{ combat: { initiative: 17 } }];
    game.combat = { initiative: 10 };
    for (const units of ["round", "turn", "combat"]) {
      const item = { ...itemMethods, name: "Haste", img: "haste.svg", actor: a };
      const model = item.system = new BuffModel();
      model.parent = item; model.actor = a; model.active = true;
      model.duration = { units, value: "7", end: "turnStart" };
      const data = await item.getEffectData({ update: false, rollData: {} });
      assert.equal(data.type, "buff");
      assert.equal(data.flags.pf1.tracker, true);
      assert.equal(data.start.time, game.time.worldTime);
      assert.equal(data.start.initiative, 17);
      assert.equal(data.system.initiative, 10);
      assert.equal(data.duration.seconds, units === "round" ? 42 : units === "turn" ? 0 : undefined);
      assert.equal(data.system.end, units === "round" ? "turnStart" : units === "turn" ? "turnEnd" : "combat");
      assert.equal(data.disabled, false);
    }
  });

  test("official PF1 12.0 emits its native toggle hook when an active buff is created", () => {
    const { BuffModel, context } = nativeBuffModel();
    const calls = [];
    context.Hooks.callAll = (...args) => calls.push(args);
    const model = new BuffModel();
    const item = { actor: actor() };
    model.parent = item; model.active = true;
    model._onCreate({}, {}, "gm");
    assert.deepEqual(calls, [["pf1.item.toggle", item, true]]);
  });

  test("official Foundry v14 import helper clears source ownership, folder and IDs and records compendium identity", async () => {
    class Document {
      constructor(uuid, pack) {
        this.uuid = uuid; this.pack = pack;
      }
      toObject() { return { _id: "original", folder: "source-folder", sort: 22, ownership: { otherUser: 3 },
        type: "buff", name: "Haste", system: {}, effects: [] }; }
    }
    const imported = vm.runInNewContext(`({${method(collectionCode, "fromCompendium", "")}})`, {
      game, CONST: { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } },
      foundry: { abstract: { Document }, utils: { setProperty } }
    });
    imported.documentClass = { schema: new Set(["ownership"]), _clearFieldsRecursively(data, keys, { callback }) {
      for (const key of keys) if (key in data) callback(data, key);
    } };
    game.items = imported;
    const s = new Document("Compendium.example.buffs.Item.source", "example.buffs");
    const originalFromUuid = globalThis.fromUuid;
    globalThis.fromUuid = async () => s;
    try {
      const a = actor();
      s.documentName = "Item"; s.type = "buff"; s.name = "Haste";
      await changeBuff(a, "add", s.uuid);
      const data = a.created[0];
      assert.equal(data._id, undefined);
      assert.equal(data.folder, undefined);
      assert.equal(data.sort, undefined);
      assert.equal(data._stats.compendiumSource, s.uuid);
      assert.equal(data.ownership.otherUser, undefined);
      assert.equal(data.ownership.gm, 3);
    } finally { globalThis.fromUuid = originalFromUuid; }
  });

  test("official Foundry v14 dispatcher routes saved behavior types and skips compendium events", async () => {
    const native = vm.runInNewContext(`({${method(regionCode, "_handleRegionEvent")}})`, { foundry });
    const a = actor();
    for (const type of ["addCondition", "removeCondition", "toggleCondition", "addBuff", "toggleBuff", "removeBuff"]) {
      const s = source();
      const model = behavior(type, { condition: "shaken", buff: s.uuid });
      model.events = new Set();
      const event = { name: model.trigger, data: { token: { actor: a } } };
      await native._handleRegionEvent.call({ system: model, inCompendium: false }, event);
    }
    assert.equal(a.conditionCalls.length, 3);
    assert.equal(a.created.length, 1);
    assert.equal(a.deleted.length, 1);
    const model = behavior("addCondition", { condition: "shaken" });
    await native._handleRegionEvent.call({ system: model, inCompendium: true },
      { name: E.TOKEN_ENTER, data: { token: { actor: a } } });
    assert.equal(a.conditionCalls.length, 3);
  });
}
