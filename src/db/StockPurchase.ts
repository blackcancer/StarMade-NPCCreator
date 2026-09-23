/** Checked, journaled stock purchases; SQL and game effects remain separate. */
import { blockGrantField } from '../core/BlockGrantHook.js';
import { creditAmount } from '../core/CreditHook.js';

/** A new purchase intent belongs to one native hook instance, not each callback. */
export const PURCHASE_INTENT_BINDING = 'tostring(luajava.bindClass("java.util.UUID"):randomUUID())';

/** Optional sale policy: persisted with the committed receipt, never in a later hook. */
export function stockPurchaseCooldown(actionId: unknown, seconds: unknown) {
  if (actionId === '') return null;
  if (typeof actionId !== 'string' || new TextEncoder().encode(actionId).length > 255) throw new Error('INVALID_PURCHASE_COOLDOWN');
  const duration = creditAmount(seconds);
  if (duration < 1 || duration > 2147483647) throw new Error('INVALID_PURCHASE_COOLDOWN');
  return { actionId, durationMs: duration * 1000 };
}

/** Validate authored values before they can become Lua or native numeric arguments. */
export function stockPurchaseFields(shopId: unknown, typeId: unknown, count: unknown, price: unknown) {
  if (typeof shopId !== 'string' || !shopId || new TextEncoder().encode(shopId).length > 255) throw new Error('INVALID_PURCHASE_SHOP');
  const amount = creditAmount(price);
  if (amount < 0) throw new Error('INVALID_PURCHASE_PRICE');
  return { shopId, typeId: blockGrantField(typeId, 'TYPE'), count: blockGrantField(count, 'COUNT'), price: amount };
}

/**
 * Emit a purchase adapter over the project journal and stock helpers.
 * A successful callback replay is inert. A fresh conversation creates a new
 * purchase intent, but any unresolved player lock still prevents another effect.
 * Native notification/credit errors are ambiguous: never grant or debit again.
 */
export function emitStockPurchaseRuntime(): string {
  return `local function _purchaseInteger(value, minimum, maximum)
  if type(value) ~= "number" or value < minimum or value > maximum or value % 1 ~= 0 then error("PURCHASE_NUMBER_RANGE",0) end
  return value
end
local function _stockPurchase(dialogObject, operationId, shopId, typeId, count, price, cooldownId, cooldownMs)
  _effectText(operationId,200); _effectText(shopId,255)
  _purchaseInteger(typeId,1,32767); _purchaseInteger(count,1,2147483647); _purchaseInteger(price,0,9007199254740991)
  local player = _playerKey(dialogObject)
  local entity = dialogObject:getEntity()
  local inventory = entity:getInventory()
  if inventory == nil then error("PURCHASE_INVENTORY_UNAVAILABLE",0) end
  if not luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):isValidType(typeId) then error("PURCHASE_ITEM_UNAVAILABLE",0) end
  local payload = "purchase/v1:" .. #shopId .. ":" .. shopId .. string.format(":%.0f:%.0f:%.0f",typeId,count,price)
  if cooldownId ~= nil then
    _effectText(cooldownId,255); _purchaseInteger(cooldownMs,1000,2147483647000)
    payload = payload .. ":cooldown:" .. #cooldownId .. ":" .. cooldownId .. string.format(":%.0f",cooldownMs)
  end
  local handle = _effectClaim(player,"purchase:" .. operationId,payload,tostring(luajava.bindClass("java.util.UUID"):randomUUID()))
  if handle.status == "committed" then return 0 end
  if handle.status ~= "pending" then error("PURCHASE_" .. handle.status .. ": " .. handle.id,0) end
  local phase = "prepared"
  local ok,result = pcall(function()
    -- Check under the player's journal lock, including stale open dialogues.
    if cooldownId ~= nil and _cooldownActive(player,cooldownId) then
      _effectFinish(handle,"prepared","failed","purchase cooldown active")
      return 1
    end
    local beforeCredits = _purchaseInteger(entity:getCredits(),0,9007199254740991)
    local beforeCount = _purchaseInteger(inventory:getOverallQuantity(typeId),0,2147483647)
    local snapshot = string.format("quantity_before=%.0f;quantity_expected=%.0f;credits_before=%.0f;credits_expected=%.0f",beforeCount,beforeCount+count,beforeCredits,beforeCredits-price)
    if beforeCredits < price or count > 2147483647-beforeCount then
      _effectFinish(handle,"prepared","failed","refused before effects; " .. snapshot)
      return 1
    end
    local savePlan = _effectSavePlan(entity,inventory)
    local reserved = _effectStage(handle,"prepared","reserved",snapshot,function() return _stockTake(shopId,typeId,count) end)
    phase = "reserved"
    if not reserved then
      _effectFinish(handle,"reserved","failed","out of stock; " .. snapshot)
      return 1
    end
    _effectStage(handle,"reserved","inventory_pending",snapshot)
    phase = "inventory_pending"
    local delivered = dialogObject:giveType(typeId,count)
    local afterCount = inventory:getOverallQuantity(typeId)
    if delivered == -1 and afterCount == beforeCount and entity:getCredits() == beforeCredits then
      _effectFinish(handle,"inventory_pending","failed","inventory full; unchanged; " .. snapshot,function() _stockAdd(shopId,typeId,count) end)
      return 1
    end
    if delivered ~= 0 or afterCount ~= beforeCount+count then error("PURCHASE_DELIVERY_UNCONFIRMED",0) end
    _effectStage(handle,"inventory_pending","inventory_confirmed",snapshot)
    phase = "inventory_confirmed"
    if price > 0 then
      _effectStage(handle,"inventory_confirmed","credits_pending",snapshot)
      phase = "credits_pending"
      if entity:getCredits() ~= beforeCredits then error("PURCHASE_BALANCE_CHANGED",0) end
      entity:setCredits(beforeCredits-price)
      if entity:getCredits() ~= beforeCredits-price then error("PURCHASE_DEBIT_UNCONFIRMED",0) end
    end
    _effectStage(handle,phase,"native_save_pending",snapshot)
    phase = "native_save_pending"
    local saved = _effectSaveNative(savePlan)
    _effectStage(handle,phase,"native_save_confirmed",saved .. "; " .. snapshot)
    phase = "native_save_confirmed"
    _effectFinish(handle,phase,"committed","delivery and debit confirmed; " .. saved .. "; " .. snapshot,function()
      if cooldownId ~= nil then _cooldownSet(player,cooldownId,cooldownMs) end
    end)
    return 0
  end)
  if not ok then
    local evidence = "phase=" .. phase .. "; " .. string.sub(tostring(result),1,60000)
    -- A prepared failure cannot have called game code. The CAS also refuses a
    -- reservation whose commit succeeded before its JDBC acknowledgement failed.
    local safelyFailed = false
    if phase == "prepared" then safelyFailed = pcall(_effectFinish,handle,"prepared","failed",evidence) end
    if not safelyFailed then pcall(_effectReconcile,handle,evidence) end
    error("PURCHASE_FAILED: " .. handle.id .. "; " .. tostring(result),0)
  end
  return result
end`;
}
