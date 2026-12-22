export const ID = "pf1-regions";

/** Use PF1's condition API so immunities and condition tracks still apply. */
export async function changeCondition(actor, action, condition) {
  if (!condition) return;
  if (!pf1.registry.conditions.has(condition)) {
    throw new Error(game.i18n.format("PF1Regions.UnknownCondition", { condition }));
  }
  if (action === "toggle") return actor.toggleCondition(condition);
  return actor.setCondition(condition, action === "add");
}

function sourceIds(item) {
  return [item.flags?.[ID]?.sourceUuid, item._stats?.compendiumSource, item.flags?.core?.sourceId]
    .filter(Boolean);
}

/** Prefer source identity; exact names also recognize manually created, untracked buffs. */
function findBuff(actor, uuid, source) {
  const buffs = actor.items.filter(item => item.type === "buff");
  const identities = [uuid, ...(source ? sourceIds(source) : [])];
  return buffs.find(item => identities.includes(item.uuid)
    || sourceIds(item).some(id => identities.includes(id)))
    ?? (source && buffs.find(item => item.name === source.name && !sourceIds(item).length));
}

/** Add means present and on; remove deletes the item; toggle only changes an existing item. */
export async function changeBuff(actor, action, uuid) {
  if (!uuid) return;
  let buff = findBuff(actor, uuid);
  let source;
  if (!buff) {
    source = await fromUuid(uuid);
    if (source?.documentName !== "Item" || source.type !== "buff") {
      throw new Error(game.i18n.format("PF1Regions.InvalidBuff", { uuid }));
    }
    buff = findBuff(actor, uuid, source);
  }

  if (buff) {
    if (action === "remove") return buff.delete();
    if (action === "toggle") return buff.setActive(!buff.isActive);
    if (!buff.isActive) return buff.setActive(true);
    return;
  }
  if (action !== "add") return;

  // Foundry's import helper clears IDs, folder, sort and ownership for the destination actor.
  const data = game.items.fromCompendium(source, { clearFolder: true, clearSort: true, keepId: false });
  data.system.active = true;
  // v12 records activation on the tracking Active Effect. Discard legacy item timing.
  if (data.system.duration) delete data.system.duration.start;
  delete data.flags?.pf1?.container;
  data.flags ??= {};
  data.flags[ID] = { ...data.flags[ID], sourceUuid: uuid };
  // PF1 creates a fresh tracker, including combat/initiative timing, during item creation.
  // Migrated v12 trackers may be identified by type without the legacy tracker flag.
  data.effects = (data.effects ?? []).filter(effect => effect.type !== "buff" && !effect.flags?.pf1?.tracker);
  return actor.createEmbeddedDocuments("Item", [data]);
}

// Native region events can arrive while a previous actor update is still pending.
// Serialize per actor so rapid crossings and linked tokens cannot race item creation/deletion.
const pending = new WeakMap();

export function queueActorAction(actor, action) {
  const previous = pending.get(actor) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(action);
  pending.set(actor, next);
  return next.finally(() => {
    if (pending.get(actor) === next) pending.delete(actor);
  });
}
