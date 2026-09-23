/** Native checkpoint boundary; this is not a distributed SQL/game transaction. */
export function emitNativeEffectSave(): string {
  return `local function _effectSaveTarget(target, state)
  if target == nil or target:getState() ~= state or target:isVolatile() then error("EFFECT_SAVE_TARGET_UNAVAILABLE",0) end
  _effectText(target:getUniqueIdentifier(),1024)
  local classes = luajava.bindClass("java.lang.Class")
  if classes.isInstance(classes:forName("org.schema.game.common.controller.SegmentController"),target) and target:isVirtualBlueprint() then error("EFFECT_SAVE_VIRTUAL_TARGET",0) end
  if classes.isInstance(classes:forName("org.schema.game.common.controller.TransientSegmentController"),target) and not target:isTouched() and not target:needsTagSave() then error("EFFECT_SAVE_TRANSIENT_TARGET",0) end
end
local function _effectSavePlan(entity, inventory)
  local state = entity:getState()
  if state == nil or state:getController() == nil then error("EFFECT_SAVE_CONTROLLER_UNAVAILABLE",0) end
  local plan = {entity=entity,inventory=inventory,state=state,targets={entity}}
  if inventory ~= nil and inventory ~= entity:getPersonalInventory() then
    local holder = inventory:getInventoryHolder()
    local classes = luajava.bindClass("java.lang.Class")
    if not classes.isInstance(classes:forName("org.schema.game.common.controller.elements.ManagerContainer"),holder) then error("EFFECT_SAVE_INVENTORY_OWNER_UNAVAILABLE",0) end
    if holder:getInventory(inventory:getParameterIndex()) ~= inventory then error("EFFECT_SAVE_INVENTORY_DETACHED",0) end
    plan.targets[2] = holder:getSegmentController()
    if plan.targets[2] == nil then error("EFFECT_SAVE_TARGET_UNAVAILABLE",0) end
  end
  for _,target in ipairs(plan.targets) do _effectSaveTarget(target,state) end
  return plan
end
local function _effectSaveNative(plan)
  -- Recheck routing and ownership: never save a different destination silently.
  local current = _effectSavePlan(plan.entity,plan.inventory)
  if plan.inventory ~= nil and plan.entity:getInventory() ~= plan.inventory then error("EFFECT_SAVE_INVENTORY_CHANGED",0) end
  if current.state ~= plan.state or current.targets[2] ~= plan.targets[2] then error("EFFECT_SAVE_OWNER_CHANGED",0) end
  local saved = {}
  for _,target in ipairs(plan.targets) do
    plan.state:getController():writeEntity(target,true)
    saved[#saved+1] = target:getUniqueIdentifier()
  end
  return "native_writer_returned=" .. table.concat(saved,",")
end`;
}
