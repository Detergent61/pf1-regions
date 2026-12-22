import { ID, changeBuff, changeCondition, queueActorAction } from "./actions.mjs";

export function registerRegionBehaviors() {
  const { StringField, DocumentUUIDField } = foundry.data.fields;
  const E = CONST.REGION_EVENTS;

  async function onRegionEvent(event) {
    if (event.name !== this.trigger || game.user.id !== game.users.activeGM?.id) return;
    const actor = event.data.token?.actor;
    if (!actor) return;
    // Snapshot the configuration before joining the actor's queue.
    const { action, target } = this.constructor;
    const value = target === "condition" ? this.condition : this.buff;
    if (!value) return;
    try {
      await queueActorAction(actor, () => target === "condition"
        ? changeCondition(actor, action, value) : changeBuff(actor, action, value));
    } catch (error) {
      console.error(`${ID} | ${this.behavior.uuid}`, error);
      ui.notifications.error(game.i18n.format("PF1Regions.ActionFailed", {
        behavior: this.behavior.name, actor: actor.name, error: error.message
      }));
    }
  }

  class RegionAction extends foundry.data.regionBehaviors.RegionBehaviorType {
    static initialTrigger = E.TOKEN_ENTER;

    static events = {
      [E.TOKEN_ENTER]: onRegionEvent,
      [E.TOKEN_EXIT]: onRegionEvent,
      [E.TOKEN_MOVE_IN]: onRegionEvent,
      [E.TOKEN_MOVE_OUT]: onRegionEvent
    };

    static defineSchema() {
      return {
        trigger: new StringField({
          required: true, nullable: false, blank: false, initial: this.initialTrigger,
          label: "PF1Regions.Trigger", hint: "PF1Regions.TriggerHint",
          choices: {
            [E.TOKEN_ENTER]: "PF1Regions.Enters",
            [E.TOKEN_EXIT]: "PF1Regions.Exits",
            [E.TOKEN_MOVE_IN]: "PF1Regions.MovesIn",
            [E.TOKEN_MOVE_OUT]: "PF1Regions.MovesOut"
          }
        })
      };
    }
  }

  class ConditionAction extends RegionAction {
    static target = "condition";

    static defineSchema() {
      return {
        ...super.defineSchema(),
        condition: new StringField({
          required: true, nullable: false, blank: true, initial: "", label: "PF1Regions.Condition",
          choices: () => ({
            "": "PF1Regions.ChooseCondition",
            ...Object.fromEntries(pf1.registry.conditions.map(condition => [condition.id, condition.name])
              .sort((a, b) => a[1].localeCompare(b[1])))
          })
        })
      };
    }
  }

  class BuffAction extends RegionAction {
    static target = "buff";

    static defineSchema() {
      return {
        ...super.defineSchema(),
        buff: new DocumentUUIDField({
          type: "Item", nullable: true, initial: null,
          label: "PF1Regions.Buff", hint: "PF1Regions.BuffHint"
        })
      };
    }
  }

  class AddCondition extends ConditionAction { static action = "add"; }
  class RemoveCondition extends ConditionAction {
    static action = "remove";
    static initialTrigger = E.TOKEN_EXIT;
  }
  class ToggleCondition extends ConditionAction { static action = "toggle"; }
  class AddBuff extends BuffAction { static action = "add"; }
  class RemoveBuff extends BuffAction {
    static action = "remove";
    static initialTrigger = E.TOKEN_EXIT;
  }
  class ToggleBuff extends BuffAction { static action = "toggle"; }

  const types = { addCondition: AddCondition, removeCondition: RemoveCondition,
    toggleCondition: ToggleCondition, addBuff: AddBuff, removeBuff: RemoveBuff, toggleBuff: ToggleBuff };
  for (const [type, model] of Object.entries(types)) {
    CONFIG.RegionBehavior.dataModels[`${ID}.${type}`] = model;
    CONFIG.RegionBehavior.typeIcons[`${ID}.${type}`] = model.target === "condition"
      ? "fa-solid fa-person" : "fa-solid fa-wand-magic-sparkles";
  }
}

Hooks.once("init", registerRegionBehaviors);
