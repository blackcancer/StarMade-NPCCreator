/** Installed giveType/inventory/credit assertions, with explicit capacity/network doubles. */
export function nativeInventoryScript(): string {
  return `local alice, bob = native:getEntity(), nativeOther:getEntity()
alice:setCredits(40); bob:setCredits(71)
assert(alice:getInventory():getOverallQuantity(424) == 0)
assert(native:giveType(424,2) == 0)
assert(alice:getInventory():getOverallQuantity(424) == 2)
assert(native.boundary.modifications == 1 and native.boundary.lastSlot >= 0)
assert(alice:getInventory():getType(native.boundary.lastSlot) == 424)
assert(alice:getInventory():getCount(native.boundary.lastSlot,424) == 2)
assert(native.boundary.volumeBefore == 0 and native.boundary.volumeAfter == 2)
native.boundary.capacity = 2
assert(native:giveType(424,1) == -1)
assert(alice:getInventory():getOverallQuantity(424) == 2 and native.boundary.modifications == 1)
assert(alice:getCredits() == 40)
assert(bob:getInventory():getOverallQuantity(424) == 0 and bob:getCredits() == 71 and nativeOther.boundary.modifications == 0)
native.boundary.capacity = 5
assert(native:giveType(424,3) == 0)
assert(alice:getInventory():getOverallQuantity(424) == 5 and native.boundary.modifications == 2)
-- Native stack update removes the old volume before adding the new stack.
assert(native.boundary.volumeTrace == "0.0:2.0;2.0:0.0;0.0:5.0;", native.boundary.volumeTrace)
assert(native.boundary.volumeBefore == 0 and native.boundary.volumeAfter == 5)
assert(alice:getCredits() == 40)
local ok,err = pcall(function() alice:getInventory():getInventoryHolder():getName() end)
assert(not ok and tostring(err):find("Unexpected inventory boundary: getName",1,true))
-- Delivery can have happened even when the native call throws while notifying.
native.boundary.capacity = 10
native.boundary.failNotification = true
local delivered,notificationError = pcall(function() return native:giveType(424,1) end)
assert(not delivered and tostring(notificationError):find("INJECTED_NOTIFICATION_FAILURE",1,true))
assert(alice:getInventory():getOverallQuantity(424) == 6 and native.boundary.modifications == 3)
assert(alice:getCredits() == 40 and bob:getCredits() == 71)
assert(bob:getInventory():getOverallQuantity(424) == 0 and nativeOther.boundary.modifications == 0)
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}
