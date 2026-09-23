/** @fileoverview Journaled payment/request/confirmation protocol for paid world actions. */

/**
 * Emit after the effect journal and player identity helpers.
 *
 * The caller supplies a stable target identity and three trusted world adapters:
 * inspect() returns the desired state's observed boolean, request() returns the
 * native activation result, and saveTarget() must durably save that same target.
 * These adapters are not a substitute for installed-engine qualification.
 * Return 2 asks for explicit player-driven confirmation, never automatic polling.
 * Losing the in-memory session leaves a durable reconciliation barrier rather
 * than repeating an uncertain debit. A committed intent replays without effects.
 */
export function emitPaidActivationRuntime(): string {
  return `local _paidActivationSessions = {}
local function _paidActivation(dialogObject,intent,targetId,price,inspect,request,saveTarget)
  _effectText(intent,200); _effectText(targetId,1024)
  if type(price) ~= "number" or price < 0 or price > 9007199254740991 or price % 1 ~= 0 then error("PAID_ACTIVATION_PRICE",0) end
  if type(inspect) ~= "function" or type(request) ~= "function" or type(saveTarget) ~= "function" then error("PAID_ACTIVATION_ADAPTER",0) end
  local player = _playerKey(dialogObject)
  local entity = dialogObject:getEntity()
  local id = "paid-activation:" .. intent
  local payload = "paid-activation/v1:" .. #targetId .. ":" .. targetId .. string.format(":%.0f",price)
  local key = #player .. ":" .. player .. id
  local session = _paidActivationSessions[key]
  if session ~= nil and session.payload ~= payload then error("EFFECT_OPERATION_CONFLICT",0) end
  if session == nil then
    local handle = _effectClaim(player,id,payload,tostring(luajava.bindClass("java.util.UUID"):randomUUID()))
    if handle.status == "committed" then return 0 end
    if handle.status ~= "pending" then error("PAID_ACTIVATION_" .. handle.status,0) end
    session = {handle=handle,payload=payload,phase="prepared"}
    _paidActivationSessions[key] = session
  end
  local handle = session.handle
  local function stage(nextPhase,evidence)
    _effectStage(handle,session.phase,nextPhase,evidence)
    session.phase = nextPhase
  end
  local function balance()
    local value = entity:getCredits()
    if type(value) ~= "number" or value < 0 or value > 9007199254740991 or value % 1 ~= 0 then error("PAID_ACTIVATION_BALANCE",0) end
    return value
  end
  local function observed()
    local value = inspect()
    if type(value) ~= "boolean" then error("PAID_ACTIVATION_TARGET_UNAVAILABLE",0) end
    return value
  end
  local ok,result = pcall(function()
    if session.phase == "prepared" then
      local before = balance()
      session.before = before
      if before < price then
        _effectFinish(handle,"prepared","failed","insufficient funds; no effects")
        return -2
      end
      -- Already-satisfied targets are free; no debit or activation request.
      if observed() then
        _effectFinish(handle,"prepared","committed","target already satisfied; no debit")
        return 1
      end
      session.plan = _effectSavePlan(entity,nil)
      stage("credits_pending",string.format("before=%.0f;expected=%.0f",before,before-price))
      entity:setCredits(before-price)
      if balance() ~= before-price then error("PAID_ACTIVATION_DEBIT_UNCONFIRMED",0) end
      stage("debit_save_pending","debit observed; native save required")
      local saved = _effectSaveNative(session.plan)
      stage("request_pending",saved)
      local requested = request()
      if requested == -1 then
        if balance() ~= before-price then error("PAID_ACTIVATION_BALANCE_CHANGED",0) end
        stage("refund_pending","explicit activation refusal")
        entity:setCredits(before)
        if balance() ~= before then error("PAID_ACTIVATION_REFUND_UNCONFIRMED",0) end
        stage("refund_save_pending","refund observed; native save required")
        local refunded = _effectSaveNative(session.plan)
        _effectFinish(handle,session.phase,"failed",refunded)
        return -1
      end
      if requested ~= 0 and requested ~= 1 then error("PAID_ACTIVATION_RESULT",0) end
      stage("awaiting_activation","request acknowledged; world effect not yet confirmed")
    end
    if session.phase ~= "awaiting_activation" then error("PAID_ACTIVATION_PHASE",0) end
    -- Check ownership before another callback can claim this pending intent.
    stage("awaiting_activation","explicit confirmation attempt")
    if not observed() then return 2 end
    stage("world_save_pending","desired target state observed")
    local evidence = _effectText(saveTarget(),65536)
    if not observed() then error("PAID_ACTIVATION_TARGET_CHANGED",0) end
    _effectFinish(handle,session.phase,"committed",evidence)
    return 0
  end)
  if not ok then
    local safe = false
    if session.phase == "prepared" then safe = pcall(_effectFinish,handle,"prepared","failed",tostring(result)) end
    if not safe then pcall(_effectReconcile,handle,tostring(result)) end
    _paidActivationSessions[key] = nil
    error("PAID_ACTIVATION_FAILED: " .. tostring(result),0)
  end
  if result ~= 2 then _paidActivationSessions[key] = nil end
  return result
end`;
}

/**
 * Bind the protocol to the conversation NPC's current affinity structure.
 * The request is absolute (never toggle), and the receipt identifies the target
 * UID, block type, coordinates and desired state. Re-resolve before observing
 * and saving: never charge for one structure and confirm a different one.
 * Sector.writeSingle includes segment data in addition to the entity tag in the
 * reference engine. Its installed behavior still requires native qualification.
 */
export function emitPaidBlockActivationAdapter(): string {
  return `local function _paidBlockActivation(dialogObject,intent,price,x,y,z,desired)
  for _,coordinate in ipairs({x,y,z}) do
    if type(coordinate) ~= "number" or coordinate < -2147483648 or coordinate > 2147483647 or coordinate % 1 ~= 0 then error("PAID_ACTIVATION_COORDINATE",0) end
  end
  if x == nil or y == nil or z == nil or type(desired) ~= "boolean" then error("PAID_ACTIVATION_TARGET",0) end
  local classes = luajava.bindClass("java.lang.Class")
  local structureClass = classes:forName("org.schema.game.common.controller.SendableSegmentController")
  local creatureClass = classes:forName("org.schema.game.common.data.creature.AIPlayer")
  local point = luajava.newInstance("org.schema.common.util.linAlg.Vector3i",x,y,z)
  local function resolve()
    local partner = dialogObject:getConverationPartner()
    if partner == nil or not classes.isInstance(creatureClass,partner) then error("PAID_ACTIVATION_NPC_UNAVAILABLE",0) end
    local creature = partner:getCreature()
    if creature == nil then error("PAID_ACTIVATION_NPC_UNAVAILABLE",0) end
    local target = creature:getAffinity()
    if target == nil or not classes.isInstance(structureClass,target) then error("PAID_ACTIVATION_AFFINITY_UNAVAILABLE",0) end
    _effectSaveTarget(target,dialogObject:getEntity():getState())
    -- Saving an entity tag (for example a moved shop) does not imply that the
    -- engine writes its segments. Require the segment writer's own eligibility.
    if classes.isInstance(classes:forName("org.schema.game.common.controller.TransientSegmentController"),target) and not target:isTouched() then error("PAID_ACTIVATION_TRANSIENT_SEGMENTS",0) end
    local piece = target:getSegmentBuffer():getPointUnsave(point)
    if piece == nil or piece:getType() == 0 then error("PAID_ACTIVATION_BLOCK_UNAVAILABLE",0) end
    local info = luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):getInfo(piece:getType())
    if not info.canActivate then error("PAID_ACTIVATION_BLOCK_UNAVAILABLE",0) end
    return target,piece
  end
  local target,piece = resolve()
  local uid,blockType = target:getUniqueIdentifier(),piece:getType()
  local identity = #uid .. ":" .. uid .. string.format(":%.0f:%.0f:%.0f:%.0f:",blockType,x,y,z) .. tostring(desired)
  local function sameTarget()
    local current,currentPiece = resolve()
    if current ~= target or current:getUniqueIdentifier() ~= uid or currentPiece:getType() ~= blockType then error("PAID_ACTIVATION_TARGET_CHANGED",0) end
    return current,currentPiece
  end
  local function inspect()
    local _,currentPiece = sameTarget()
    return currentPiece:isActive() == desired
  end
  local function request()
    sameTarget()
    return dialogObject:activateBlock(x,y,z,desired)
  end
  local function save()
    local current = sameTarget()
    luajava.bindClass("org.schema.game.common.data.world.Sector"):writeSingle(current:getState(),current)
    sameTarget()
    return "native_segment_writer_returned=" .. uid
  end
  return _paidActivation(dialogObject,intent,identity,price,inspect,request,save)
end`;
}
