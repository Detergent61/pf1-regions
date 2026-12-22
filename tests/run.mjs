import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const targetIndex = process.argv.indexOf("--target");
const target = targetIndex < 0 ? "pf1-v11" : process.argv[targetIndex + 1];
assert.ok(["pf1-v11", "pf1-v12"].includes(target), "--target must be pf1-v11 or pf1-v12");
const isV12 = target === "pf1-v12";
const moduleUrl = new URL(isV12 ? "../pf1-v12/" : "../", import.meta.url);
const root = fileURLToPath(moduleUrl);
const { ID, changeBuff, changeCondition, queueActorAction } = await import(new URL("scripts/actions.mjs", moduleUrl));
const tests = [];
const test = (name, run) => tests.push({ name, run });
const E = { TOKEN_ENTER: "tokenEnter", TOKEN_EXIT: "tokenExit",
  TOKEN_MOVE_IN: "tokenMoveIn", TOKEN_MOVE_OUT: "tokenMoveOut" };
const hooks = [];
class Field { constructor(options) { this.options = options; } }
// Focused test double for choice-field validation in both distribution tracks.
// The full Foundry validator still needs a live-world check.
class ChoiceStringField extends Field {
  validate(value) {
    if (typeof value !== "string") throw new TypeError("must be a string");
    if (value === "" && this.options.blank !== true) throw new Error("may not be a blank string");
    const choices = typeof this.options.choices === "function" ? this.options.choices() : this.options.choices;
    if (choices && !Object.hasOwn(choices, value)) throw new Error("is not a valid choice");
  }
}
class RegionBehaviorType {
  constructor(data = {}) {
    for (const [key, field] of Object.entries(this.constructor.defineSchema())) {
      const value = Object.hasOwn(data, key) ? data[key] : field.options.initial;
      field.validate?.(value);
      this[key] = value;
    }
  }
}
globalThis.CONST = { REGION_EVENTS: E };
globalThis.CONFIG = { RegionBehavior: { dataModels: {}, typeIcons: {} } };
globalThis.foundry = { data: { fields: { StringField: ChoiceStringField, DocumentUUIDField: Field },
  regionBehaviors: { RegionBehaviorType } } };
globalThis.Hooks = { once: (name, callback) => hooks.push({ name, callback }) };
await import(new URL("scripts/main.mjs", moduleUrl));
hooks[0].callback();
const models = CONFIG.RegionBehavior.dataModels;
let sources, imports, notices;
let itemCounter = 0;

class Registry extends Map {
  map(fn) { return [...this.values()].map(fn); }
  trackedConditions() { return [["shaken", "frightened"]]; }
}

function reset() {
  sources = new Map(); imports = []; notices = [];
  globalThis.pf1 = { registry: { conditions: new Registry([
    ["shaken", { id: "shaken", name: "Shaken", texture: "shaken.svg" }],
    ["frightened", { id: "frightened", name: "Frightened", texture: "fear.svg" }]
  ]) } };
  globalThis.fromUuid = async uuid => sources.get(uuid) ?? null;
  globalThis.game = {
    user: { id: "gm" }, users: { activeGM: { id: "gm" } }, time: { worldTime: 1234 },
    i18n: { format: (key, data) => `${key}: ${Object.values(data).join(" ")}` },
    items: { fromCompendium(source, options) {
      imports.push(options);
      const data = source.toObject();
      delete data._id;
      return data;
    } }
  };
  globalThis.ui = { notifications: { error: message => notices.push(message) } };
}

function source(uuid = "Item.source", changes = {}) {
  const data = { _id: "source", name: "Haste", type: "buff", system: {
    active: false, level: 7, duration: { start: 1, value: "7", units: "round" }
  }, flags: {}, effects: [], ...changes };
  const result = { uuid, documentName: "Item", ...data, toObject: () => structuredClone(data) };
  sources.set(uuid, result);
  return result;
}

function owned(actor, data = {}) {
  const id = `buff${++itemCounter}`;
  const item = { id, uuid: `Actor.test.Item.${id}`, type: "buff", name: "Haste",
    system: { active: false }, flags: {}, calls: [], ...data,
    get isActive() { return this.system.active; },
    async setActive(active) { this.calls.push(active); this.system.active = active; },
    async delete() { actor.items.splice(actor.items.indexOf(this), 1); actor.deleted.push(this.id); }
  };
  actor.items.push(item);
  return item;
}

function actor() {
  return {
    name: "Test actor", items: [], created: [], deleted: [], conditionCalls: [], statuses: new Set(),
    async createEmbeddedDocuments(type, data) {
      assert.equal(type, "Item");
      // Yield to make missing serialization observable in rapid-crossing tests.
      await Promise.resolve();
      this.created.push(...structuredClone(data));
      return data.map(item => owned(this, item));
    },
    async setCondition(condition, active) {
      this.conditionCalls.push(["set", condition, active]);
      if (active) this.statuses.add(condition); else this.statuses.delete(condition);
    },
    async toggleCondition(condition) {
      this.conditionCalls.push(["toggle", condition]);
      if (this.statuses.has(condition)) this.statuses.delete(condition); else this.statuses.add(condition);
    }
  };
}

function behavior(type, data = {}) {
  const Model = models[`${ID}.${type}`];
  const model = new Model(data);
  model.behavior = { name: type, uuid: `Scene.scene.Region.region.RegionBehavior.${type}` };
  return Object.assign(model, data);
}

function dispatch(model, a, name = model.trigger, extra = {}) {
  return model.constructor.events[name].call(model, {
    name, user: { id: "player", isSelf: false }, data: { token: { actor: a }, ...extra }
  });
}

test("manifest declares six independent behaviors and all package paths exist", async () => {
  const manifest = JSON.parse(await readFile(join(root, "module.json"), "utf8"));
  const language = JSON.parse(await readFile(join(root, "lang/en.json"), "utf8"));
  assert.equal(manifest.id, ID);
  assert.deepEqual(manifest.compatibility, isV12
    ? { minimum: "14.370", verified: "14", maximum: "14" }
    : { minimum: "13", verified: "13", maximum: "13" });
  assert.deepEqual(manifest.relationships.systems[0].compatibility, isV12
    ? { minimum: "12.0", verified: "12.0", maximum: "12.999" }
    : { minimum: "11.11", verified: "11.11", maximum: "11.999" });
  assert.equal(manifest.relationships.requires, undefined);
  assert.equal(Object.keys(manifest.documentTypes.RegionBehavior).length, 6);
  for (const type of Object.keys(manifest.documentTypes.RegionBehavior)) {
    assert.ok(models[`${ID}.${type}`]);
    assert.ok(language.TYPES.RegionBehavior[`${ID}.${type}`]);
  }
  for (const path of [...manifest.esmodules, ...manifest.languages.map(l => l.path),
    manifest.readme, manifest.license]) await access(join(root, path));
});

test("registration uses init and native behavior events without token polling hooks", () => {
  assert.deepEqual(hooks.map(h => h.name), ["init"]);
  for (const Model of Object.values(models)) {
    assert.deepEqual(Object.keys(Model.events), Object.values(E));
    assert.equal(Object.keys(Model.defineSchema()).length, 2);
  }
});

test("each behavior has one fixed action and target, with appropriate trigger defaults", () => {
  for (const target of ["Condition", "Buff"]) {
    for (const action of ["add", "remove", "toggle"]) {
      const model = behavior(`${action}${target}`);
      assert.equal(model.constructor.action, action);
      assert.equal(model.constructor.target, target.toLowerCase());
      assert.equal(model.trigger, action === "remove" ? E.TOKEN_EXIT : E.TOKEN_ENTER);
      assert.equal(model.action, undefined);
    }
  }
});

test("condition choices read the live PF1 registry, including custom conditions", () => {
  const choices = models[`${ID}.addCondition`].defineSchema().condition.options.choices;
  assert.equal(choices().shaken, "Shaken");
  pf1.registry.conditions.set("custom", { id: "custom", name: "Custom" });
  assert.equal(choices().custom, "Custom");
});

test("all three condition behaviors can be created empty before choosing a condition", async () => {
  const a = actor();
  for (const type of ["addCondition", "removeCondition", "toggleCondition"]) {
    const model = behavior(type);
    assert.equal(model.condition, "");
    await dispatch(model, a);
  }
  assert.deepEqual(a.conditionCalls, []);
  assert.equal(notices.length, 0);
});

test("condition behaviors accept registered conditions and reject unknown selections", () => {
  for (const type of ["addCondition", "removeCondition", "toggleCondition"]) {
    assert.equal(behavior(type, { condition: "shaken" }).condition, "shaken");
    assert.throws(() => behavior(type, { condition: "missing" }), /not a valid choice/);
    assert.throws(() => behavior(type, { condition: null }), /must be a string/);
  }
});

test("add/remove/toggle conditions delegate to PF1 public methods", async () => {
  const a = actor();
  for (const action of ["add", "remove", "toggle"]) await changeCondition(a, action, "shaken");
  assert.deepEqual(a.conditionCalls, [["set", "shaken", true], ["set", "shaken", false], ["toggle", "shaken"]]);
});

test("blank conditions do nothing and unknown conditions fail before actor updates", async () => {
  const a = actor();
  await changeCondition(a, "add", "");
  await assert.rejects(changeCondition(a, "add", "missing"), /UnknownCondition/);
  assert.deepEqual(a.conditionCalls, []);
});

test("Add Buff creates an active copy with fresh timing and preserves source/custom data", async () => {
  const a = actor();
  const s = source("Item.source", { flags: { other: { custom: true } }, effects: [
    { _id: "tracker", flags: { pf1: { tracker: true } } }, { _id: "custom", flags: {} }
  ] });
  const before = s.toObject();
  await changeBuff(a, "add", s.uuid);
  assert.equal(a.created.length, 1);
  const data = a.created[0];
  assert.equal(data.system.active, true);
  assert.equal(data.system.duration.start, isV12 ? undefined : game.time.worldTime);
  assert.equal(data.system.duration.value, "7");
  assert.equal(data.system.level, 7);
  assert.equal(data.flags.other.custom, true);
  assert.equal(data.flags[ID].sourceUuid, s.uuid);
  assert.deepEqual(data.effects.map(e => e._id), ["custom"]);
  assert.equal(data._id, undefined);
  assert.deepEqual(s.toObject(), before);
  assert.deepEqual(imports[0], { clearFolder: true, clearSort: true, keepId: false });
});

test("Add Buff activates an existing inactive copy without adding an item", async () => {
  const a = actor();
  const b = owned(a, { flags: { [ID]: { sourceUuid: "Item.source" } } });
  await changeBuff(a, "add", "Item.source");
  assert.deepEqual(b.calls, [true]);
  assert.equal(a.created.length, 0);
});

test("Add Buff leaves an active copy and its duration unchanged", async () => {
  const a = actor();
  const b = owned(a, { system: { active: true, duration: { start: 50 } },
    flags: { [ID]: { sourceUuid: "Item.source" } } });
  await changeBuff(a, "add", "Item.source");
  assert.deepEqual(b.calls, []);
  assert.equal(b.system.duration.start, 50);
  assert.equal(a.created.length, 0);
});

test("repeated Add Buff events create only one item", async () => {
  const a = actor(), s = source();
  await changeBuff(a, "add", s.uuid);
  await changeBuff(a, "add", s.uuid);
  assert.equal(a.items.length, 1);
  assert.equal(a.created.length, 1);
});

test("Toggle Buff reverses existing inactive and active states without creating items", async () => {
  const a = actor();
  const b = owned(a, { flags: { [ID]: { sourceUuid: "Item.source" } } });
  await changeBuff(a, "toggle", "Item.source");
  await changeBuff(a, "toggle", "Item.source");
  assert.deepEqual(b.calls, [true, false]);
  assert.equal(a.created.length, 0);
});

test("Toggle Buff does nothing when a valid source has no matching copy", async () => {
  const a = actor(), s = source();
  await changeBuff(a, "toggle", s.uuid);
  assert.equal(a.items.length, 0);
});

test("Remove Buff deletes the selected buff and keeps unrelated items", async () => {
  const a = actor();
  const b = owned(a, { flags: { [ID]: { sourceUuid: "Item.source" } } });
  const other = owned(a, { name: "Bless" });
  await changeBuff(a, "remove", "Item.source");
  assert.deepEqual(a.deleted, [b.id]);
  assert.deepEqual(a.items, [other]);
});

test("Remove Buff does nothing when a valid source has no matching copy", async () => {
  const a = actor(), s = source();
  await changeBuff(a, "remove", s.uuid);
  assert.deepEqual(a.deleted, []);
});

for (const kind of ["direct", "compendium", "legacy"]) {
  test(`existing buffs match ${kind} identity even after the source disappears`, async () => {
    const a = actor();
    const data = kind === "direct" ? { uuid: "Item.source" }
      : kind === "compendium" ? { _stats: { compendiumSource: "Item.source" } }
        : { flags: { core: { sourceId: "Item.source" } } };
    const b = owned(a, data);
    await changeBuff(a, "add", "Item.source");
    assert.deepEqual(b.calls, [true]);
    assert.equal(a.created.length, 0);
  });
}

test("an untracked exact-name buff is reused and activated", async () => {
  const a = actor(), s = source();
  const b = owned(a);
  await changeBuff(a, "add", s.uuid);
  assert.deepEqual(b.calls, [true]);
  assert.equal(a.items.length, 1);
});

test("UUID identity takes precedence over an untracked same-name item", async () => {
  const a = actor(), s = source();
  const other = owned(a);
  const b = owned(a, { flags: { [ID]: { sourceUuid: s.uuid } } });
  await changeBuff(a, "remove", s.uuid);
  assert.deepEqual(a.deleted, [b.id]);
  assert.deepEqual(a.items, [other]);
});

test("different known sources stay distinct despite sharing a name", async () => {
  const a = actor(), s = source();
  const other = owned(a, { _stats: { compendiumSource: "Item.other" } });
  await changeBuff(a, "add", s.uuid);
  assert.equal(a.items.length, 2);
  assert.deepEqual(other.calls, []);
});

test("an actor-owned source reuses a buff with the same original compendium identity", async () => {
  const a = actor(), s = source("Actor.other.Item.source");
  s._stats = { compendiumSource: "Compendium.example.buffs.Item.haste" };
  const b = owned(a, { _stats: { compendiumSource: s._stats.compendiumSource } });
  await changeBuff(a, "add", s.uuid);
  assert.deepEqual(b.calls, [true]);
  assert.equal(a.created.length, 0);
});

test("same-name spells never count as buffs", async () => {
  const a = actor(), s = source();
  const spell = owned(a, { type: "spell" });
  await changeBuff(a, "add", s.uuid);
  assert.deepEqual(spell.calls, []);
  assert.equal(a.created.length, 1);
});

test("missing, non-item and non-buff sources fail without writing actor data", async () => {
  const a = actor();
  for (const s of [null, { documentName: "Actor", type: "buff" }, { documentName: "Item", type: "spell" }]) {
    sources.set("Item.invalid", s);
    await assert.rejects(changeBuff(a, "add", "Item.invalid"), /InvalidBuff/);
  }
  assert.equal(a.created.length, 0);
});

test("an empty buff selector does nothing", async () => {
  const a = actor();
  await changeBuff(a, "add", null);
  assert.equal(a.created.length, 0);
});

test("queued parallel additions to a linked actor produce one active item", async () => {
  const a = actor(), s = source();
  await Promise.all(Array.from({ length: 5 }, () => queueActorAction(a, () => changeBuff(a, "add", s.uuid))));
  assert.equal(a.created.length, 1);
  assert.equal(a.items[0].isActive, true);
});

test("rapid entry followed by exit completes addition before removal", async () => {
  const a = actor(), s = source();
  await Promise.all([
    dispatch(behavior("addBuff", { buff: s.uuid }), a),
    dispatch(behavior("removeBuff", { buff: s.uuid }), a)
  ]);
  assert.equal(a.created.length, 1);
  assert.equal(a.deleted.length, 1);
  assert.equal(a.items.length, 0);
});

test("a failed queued action does not block the next action", async () => {
  const a = actor();
  const failed = queueActorAction(a, async () => { throw new Error("failure"); });
  const next = queueActorAction(a, () => changeCondition(a, "add", "shaken"));
  await assert.rejects(failed, /failure/);
  await next;
  assert.equal(a.statuses.has("shaken"), true);
});

test("one actor's queue does not hold up another actor", async () => {
  const a = actor(), b = actor();
  let release;
  const waiting = queueActorAction(a, () => new Promise(resolve => { release = resolve; }));
  await queueActorAction(b, () => changeCondition(b, "add", "shaken"));
  assert.equal(b.statuses.has("shaken"), true);
  release();
  await waiting;
});

test("only the designated GM processes a player-triggered event", async () => {
  const a = actor(), model = behavior("toggleCondition", { condition: "shaken" });
  for (const id of ["player", "other-gm", "gm"]) {
    game.user.id = id;
    await dispatch(model, a);
  }
  assert.deepEqual(a.conditionCalls, [["toggle", "shaken"]]);
});

test("no active GM means no actor writes", async () => {
  const a = actor();
  game.users.activeGM = null;
  await dispatch(behavior("addCondition", { condition: "shaken" }), a);
  assert.deepEqual(a.conditionCalls, []);
});

test("an unselected trigger does not run the action", async () => {
  const a = actor(), model = behavior("addCondition", { condition: "shaken" });
  for (const name of [E.TOKEN_EXIT, E.TOKEN_MOVE_IN, E.TOKEN_MOVE_OUT]) await dispatch(model, a, name);
  assert.deepEqual(a.conditionCalls, []);
});

test("empty configurations and tokens without actors are skipped", async () => {
  const a = actor();
  await dispatch(behavior("addCondition"), a);
  await dispatch(behavior("addBuff"), a);
  await dispatch(behavior("addCondition", { condition: "shaken" }), null);
  assert.deepEqual(a.conditionCalls, []);
  assert.equal(notices.length, 0);
});

test("movement triggers route native events directly without inspecting geometry", async () => {
  const a = actor();
  for (const trigger of [E.TOKEN_MOVE_IN, E.TOKEN_MOVE_OUT]) {
    await dispatch(behavior("toggleCondition", { condition: "shaken", trigger }), a, trigger,
      { elevation: 100, segments: [{ type: "ENTER" }, { type: "EXIT" }] });
  }
  assert.equal(a.conditionCalls.length, 2);
  assert.equal(a.statuses.has("shaken"), false);
});

test("an unlinked token updates its synthetic actor instead of its base actor", async () => {
  const base = actor(), synthetic = actor(), s = source();
  synthetic.baseActor = base;
  await dispatch(behavior("addBuff", { buff: s.uuid }), synthetic);
  assert.equal(synthetic.created.length, 1);
  assert.equal(base.created.length, 0);
});

test("event failures are reported and later events can proceed", async () => {
  const a = actor(), model = behavior("addBuff", { buff: "Item.missing" });
  const errors = [], original = console.error;
  console.error = (...args) => errors.push(args);
  try { await dispatch(model, a); } finally { console.error = original; }
  assert.equal(errors.length, 1);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /InvalidBuff/);
  source("Item.missing");
  await dispatch(model, a);
  assert.equal(a.created.length, 1);
});

test("all six registered behavior handlers perform their individual action", async () => {
  const a = actor(), s = source();
  for (const type of ["addCondition", "removeCondition", "toggleCondition"]) {
    await dispatch(behavior(type, { condition: "shaken" }), a);
  }
  for (const type of ["addBuff", "toggleBuff", "removeBuff"]) {
    await dispatch(behavior(type, { buff: s.uuid }), a);
  }
  assert.equal(a.conditionCalls.length, 3);
  assert.equal(a.created.length, 1);
  assert.equal(a.deleted.length, 1);
});

// Optional: exercise the exact public method bodies from a read-only PF1 v11.11 source tree.
const upstreamIndex = process.argv.indexOf("--pf1-source");
if (upstreamIndex >= 0) {
  assert.equal(isV12, false, "--pf1-source is for the v11 checkout; v12 reads PF1_V12_SYSTEM instead");
  const upstream = process.argv[upstreamIndex + 1];
  const manifest = JSON.parse(await readFile(join(upstream, "public/system.json"), "utf8"));
  assert.equal(manifest.version, "11.11");
  const actorSource = await readFile(join(upstream, "module/documents/actor/actor-pf.mjs"), "utf8");
  const buffSource = await readFile(join(upstream, "module/documents/item/item-buff.mjs"), "utf8");
  const methods = ["toggleCondition", "setCondition", "setConditions"].map(name => {
    const method = actorSource.match(new RegExp(`^  async ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^  \\}`, "m"));
    assert.ok(method, `PF1 method ${name} found`);
    return method[0];
  }).join(",\n");
  test("official PF1 11.11 condition methods preserve immunity and condition tracks", async () => {
    const context = { pf1, console: { ...console, warn() {} }, foundry: { utils: {
      deepClone: structuredClone, getType: () => "Object"
    } } };
    const a = Object.assign(actor(), vm.runInNewContext(`({${methods}})`, context));
    a.effects = [];
    a.getConditionImmunities = () => new Set(["shaken"]);
    a._conditionToggleNotify = () => {};
    a.createEmbeddedDocuments = async function(type, data) {
      assert.equal(type, "ActiveEffect");
      for (const d of data) {
        this.effects.push({ id: d.statuses[0], statuses: new Set(d.statuses) });
        for (const id of d.statuses) this.statuses.add(id);
      }
    };
    a.deleteEmbeddedDocuments = async function(type, ids) {
      assert.equal(type, "ActiveEffect");
      for (const id of ids) this.statuses.delete(id);
      this.effects = this.effects.filter(e => !ids.includes(e.id));
    };
    await changeCondition(a, "add", "shaken");
    assert.equal(a.statuses.has("shaken"), false);
    a.getConditionImmunities = () => new Set();
    await changeCondition(a, "add", "shaken");
    await changeCondition(a, "add", "frightened");
    assert.equal(a.statuses.has("shaken"), false);
    assert.equal(a.statuses.has("frightened"), true);
    await changeCondition(a, "toggle", "frightened");
    assert.equal(a.statuses.has("frightened"), false);
  });
  test("official PF1 11.11 buff setActive uses a normal system.active update", async () => {
    const code = buffSource.replace(/^import .*;\r?\n/gm, "").replace("export class ItemBuffPF", "class ItemBuffPF");
    const Buff = vm.runInNewContext(`${code}\nItemBuffPF;`, { ItemPF: class {} });
    const a = actor(), b = new Buff();
    b.uuid = "Item.source"; b.type = "buff"; b.system = { active: false }; b.flags = {};
    const updates = [];
    b.update = async data => { updates.push({ ...data }); b.system.active = data["system.active"]; };
    a.items.push(b);
    await changeBuff(a, "add", b.uuid);
    await changeBuff(a, "toggle", b.uuid);
    assert.deepEqual(updates, [{ "system.active": true }, { "system.active": false }]);
  });
}

if (isV12) {
  const { registerV12Contracts } = await import("./v12-contracts.mjs");
  await registerV12Contracts({ test, actor, source, behavior, dispatch, changeBuff, changeCondition, models, E, ID });
}

let failures = 0;
for (const { name, run } of tests) {
  reset();
  try {
    await run();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures++;
    console.error(`FAIL ${name}\n`, error);
  }
}
console.log(`\n${tests.length - failures}/${tests.length} checks passed.`);
process.exitCode = failures ? 1 : 0;
