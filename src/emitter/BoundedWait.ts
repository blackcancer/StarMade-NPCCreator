/** Original native delayed-queue adapter. No external Java source is embedded. */
import { DIALOGUE_WAIT_LIMITS } from '../core/DialogueWaits.js';

/**
 * Owned runtime under qualification. Entry integration is deliberately separate
 * from this emitter: producing this helper alone does not enable wait export.
 * Jobs own weak engine references; callback arguments bind exact generations.
 */
export function emitBoundedWaitRuntime(): string {
  return `-- NPCC_BOUNDED_WAIT_RUNTIME_V1
-- Conversation callbacks only. Notification-only Goodbye does not cancel.
local __npc_waitSystem = luajava.bindClass("java.lang.System")
local __npc_waitTransition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local __npc_waitOrigin = __npc_waitSystem:nanoTime()
local __npc_waitOwners = luajava.newInstance("java.util.WeakHashMap")
local __npc_waitConversationField, __npc_waitDialogAIField, __npc_waitQueueField
local function __npc_waitClock()
  return math.floor((__npc_waitSystem:nanoTime() - __npc_waitOrigin) / 1000000)
end
local function __npc_waitWeak(value)
  return luajava.newInstance("java.lang.ref.WeakReference", value)
end
local function __npc_waitSame(a, b)
  if a == nil or b == nil then return false end
  local identities = luajava.newInstance("java.util.IdentityHashMap")
  identities:put(a, true)
  return identities:containsKey(b)
end
local function __npc_waitRegistered(value)
  return __npc_waitSame(value, value:getState():getLocalAndRemoteObjectContainer():getLocalObjects():get(value:getId()))
end
local function __npc_waitQueue(d)
  if __npc_waitQueueField == nil then
    local classes = luajava.bindClass("java.lang.Class")
    local aiClass = classes:forName("org.schema.game.common.data.player.dialog.AICreatureDialogAI")
    local field = classes.getDeclaredField(aiClass, "delayedFollowUpHooks")
    if classes.getName(field:getType()) ~= "it.unimi.dsi.fastutil.objects.ObjectArrayList" then error("WAIT_QUEUE_ABI_MISMATCH", 0) end
    field:setAccessible(true)
    __npc_waitQueueField = field
  end
  return __npc_waitQueueField:get(d)
end
local function __npc_waitDrainOwnedHead(d, j)
  local queue = __npc_waitQueue(d)
  if queue:size() == 0 or not __npc_waitSame(j.queued:get(), queue:get(0)) then return false end
  -- LuaJ may choose remove(Object) for a numeric argument: use the unambiguous
  -- native range method and acknowledge its size change before completing.
  local size = queue:size()
  queue:removeElements(0, 1)
  return queue:size() == size - 1
end
local function __npc_waitConversation(d)
  -- Read-only pinned private ABI: a partner-only public check admits stale AI
  -- callbacks after a different conversation is opened with the same NPC.
  if __npc_waitConversationField == nil then
    local classes = luajava.bindClass("java.lang.Class")
    local managerClass = classes:forName("org.schema.game.common.data.player.dialog.PlayerConversationManager")
    local conversationClass = classes:forName("org.schema.game.common.data.player.dialog.PlayerConversation")
    local ownerField = classes.getDeclaredField(managerClass, "conversation")
    local aiField = classes.getDeclaredField(conversationClass, "dialogAI")
    if classes.getName(ownerField:getType()) ~= "org.schema.game.common.data.player.dialog.PlayerConversation"
        or classes.getName(aiField:getType()) ~= "org.schema.game.common.data.player.dialog.AICreatureDialogAI" then
      error("WAIT_OWNER_ABI_MISMATCH", 0)
    end
    ownerField:setAccessible(true); aiField:setAccessible(true)
    __npc_waitConversationField, __npc_waitDialogAIField = ownerField, aiField
  end
  local manager = d:getEntity():getPlayerConversationManager()
  if manager == nil then return nil end
  local conversation = __npc_waitConversationField:get(manager)
  if conversation == nil or not __npc_waitSame(d, __npc_waitDialogAIField:get(conversation)) then return nil end
  return conversation
end
local function __npc_waitOwner(d, j, entering)
  local state, player, partner = j.state:get(), j.player:get(), j.partner:get()
  if not __npc_waitSame(state, d:getStateCurrent()) or not __npc_waitSame(player, d:getEntity())
      or not __npc_waitSame(partner, d:getConverationPartner()) then return false end
  if not entering and state:isNewState() then return false end
  if player:isMarkedForDeleteVolatile() or not __npc_waitRegistered(player) then return false end
  local manager = player:getPlayerConversationManager()
  if manager == nil or not manager:isConverationPartner(partner) then return false end
  if not __npc_waitSame(j.conversation:get(), __npc_waitConversation(d)) then return false end
  local body = j.body:get()
  local health = partner:getHealth()
  if health ~= health or math.abs(health) == math.huge then error("WAIT_INVALID_NPC_HEALTH", 0) end
  if not __npc_waitSame(body, partner:getCreature()) or health <= 0
      or body:isMarkedForDeleteVolatile() or body:isMarkedForPermanentDelete()
      or not __npc_waitRegistered(body) then return false end
  local affinity = body:getAffinity()
  if j.affinity == nil then return affinity == nil end
  if not __npc_waitSame(j.affinity:get(), affinity) or affinity:isMarkedForDeleteVolatile()
      or affinity:isMarkedForPermanentDelete() or not __npc_waitRegistered(affinity) then return false end
  local classes = luajava.bindClass("java.lang.Class")
  if classes.isInstance(classes:forName("org.schema.game.common.controller.SegmentController"), affinity)
      and not affinity:getState():getUniverse():existsSector(affinity:getSectorId()) then return false end
  return true
end
local function __npc_waitBag(d)
  local bag = __npc_waitOwners:get(d)
  if bag == nil then
    -- WeakHashMap is identity-safe only for this pinned native AI equality ABI.
    local classes = luajava.bindClass("java.lang.Class")
    local object = classes:forName("java.lang.Object")
    if classes.getName(d:getClass()) ~= "org.schema.game.common.data.player.dialog.AICreatureDialogAI" then
      error("WAIT_UNSUPPORTED_NATIVE_OWNER_CLASS", 0)
    end
    local parameter = { object }
    if not __npc_waitSame(classes.getMethod(d:getClass(), "equals", parameter):getDeclaringClass(), object)
        or not __npc_waitSame(classes.getMethod(d:getClass(), "hashCode", {}):getDeclaringClass(), object) then
      error("WAIT_UNSUPPORTED_OWNER_EQUALITY", 0)
    end
    bag = { jobs = {}, pending = 0, receipts = {}, receiptOrder = {}, active = nil }
    __npc_waitOwners:put(d, bag)
  end
  return bag
end
local function __npc_waitTerminal(j, code, reason, routable)
  j.code, j.reason, j.routable = code, reason, routable
  return true
end
local function __npc_waitValidClock(now)
  return type(now) == "number" and now == now and now >= 0 and now <= 9007199254740991 and now % 1 == 0
end
local function __npc_waitPollJob(d, bag, j)
  if j.code ~= nil then return true end
  if bag.active ~= j.generation or not __npc_waitOwner(d, j, false) then
    return __npc_waitTerminal(j, 3, "owner-lost", false)
  end
  if j.cancelled then return __npc_waitTerminal(j, 3, "explicit-cancel", true) end
  local clockOk, now = pcall(j.clock)
  if not clockOk then return __npc_waitTerminal(j, 2, "clock-error", true) end
  if not __npc_waitValidClock(now) or now < j.lastClock then return __npc_waitTerminal(j, 2, "invalid-clock", true) end
  j.lastClock = now
  local elapsed = now - j.startedAt
  if elapsed >= j.timeout then return __npc_waitTerminal(j, 1, "deadline", true) end
  if elapsed < j.nextDueElapsed then return false end
  j.observations = j.observations + 1
  local ok, observed = pcall(j.observe, d)
  if not ok then return __npc_waitTerminal(j, 2, "observation-error", true) end
  if type(observed) ~= "boolean" then return __npc_waitTerminal(j, 2, "nonboolean-observation", true) end
  if observed then return __npc_waitTerminal(j, 0, "condition-true", true) end
  j.nextDueElapsed = math.min(elapsed + j.interval, j.timeout)
  return false
end
function _npcWaitPoll(d, generation, queued)
  local bag = __npc_waitOwners:get(d)
  local j = bag and bag.jobs[generation]
  if j == nil then
    -- A retired native descriptor can be replayed after its job/receipt is gone.
    -- Its callback owns a weak reference to exactly that descriptor, not the AI.
    -- Never return true: the ordinary native follow-up would write NONE.
    if queued ~= nil then pcall(__npc_waitDrainOwnedHead, d, { queued = queued }) end
    return false
  end
  local ok, result = pcall(__npc_waitPollJob, d, bag, j)
  if not ok then result = __npc_waitTerminal(j, 2, "owner-error", false) end
  if result then
    -- Native follow-up.handle writes states even for a valid owned completion.
    -- Complete directly inside the boolean callback, bypassing that wrapper.
    -- Remove only our exact queued head, on the same authorized engine thread.
    local drained, removed = pcall(__npc_waitDrainOwnedHead, d, j)
    if drained and removed then _npcWaitComplete(d, generation)
    else __npc_waitTerminal(j, 2, "queue-cleanup-error", false) end
    -- The engine must not execute the old follow-up or remove the next head.
    return false
  end
  return result
end
function _npcWaitComplete(d, generation)
  local bag = __npc_waitOwners:get(d)
  local j = bag and bag.jobs[generation]
  if j == nil then return 0 end
  if j.code == nil then return 0 end
  local receipt = { generation = generation, code = j.code, reason = j.reason,
    observations = j.observations, navigation = "suppressed" }
  -- Keep terminal evidence before a potentially engine-absorbed routing failure.
  bag.receipts[generation] = receipt
  table.insert(bag.receiptOrder, generation)
  if #bag.receiptOrder > ${DIALOGUE_WAIT_LIMITS.receiptsPerOwner} then bag.receipts[table.remove(bag.receiptOrder, 1)] = nil end
  if j.routable and bag.active == generation then
    local ok, navigated = pcall(function()
      if not __npc_waitOwner(d, j, false) then return false end
      local state = d:getStateCurrent()
      local target = state:getStateData():getOutput(__npc_waitTransition.DIALOG_HOOK, j.code)
      state:stateTransition(__npc_waitTransition.DIALOG_HOOK, j.code)
      return __npc_waitSame(target, d:getStateCurrent())
    end)
    receipt.navigation = ok and navigated == true and "confirmed" or "failed"
  end
  bag.jobs[generation] = nil
  bag.pending = bag.pending - 1
  if bag.active == generation then bag.active = nil end
  return 0
end
local function __npc_waitStart(d, generation, observe, interval, timeout, clock)
  local bag = __npc_waitBag(d)
  if bag.jobs[generation] ~= nil then return -1 end
  if bag.receipts[generation] ~= nil then return 2 end
  if bag.pending >= ${DIALOGUE_WAIT_LIMITS.pendingPerOwner} then return 2 end
  if type(generation) ~= "string" or generation == "" or #generation > 128
      or type(observe) ~= "function" or type(clock) ~= "function"
      or type(interval) ~= "number" or interval % 1 ~= 0 or interval < 1 or interval > ${DIALOGUE_WAIT_LIMITS.milliseconds}
      or type(timeout) ~= "number" or timeout % 1 ~= 0 or timeout < 1 or timeout > ${DIALOGUE_WAIT_LIMITS.milliseconds} then return 2 end
  local now = clock()
  if not __npc_waitValidClock(now) then return 2 end
  local player, partner, state = d:getEntity(), d:getConverationPartner(), d:getStateCurrent()
  local classes = luajava.bindClass("java.lang.Class")
  if partner == nil or not classes.isInstance(classes:forName("org.schema.game.common.data.creature.AIPlayer"), partner) then return 3 end
  local body = partner:getCreature()
  if player == nil or state == nil or body == nil then return 3 end
  local conversation = __npc_waitConversation(d)
  if conversation == nil then return 3 end
  local affinity = body:getAffinity()
  local j = { generation = generation, state = __npc_waitWeak(state), player = __npc_waitWeak(player), partner = __npc_waitWeak(partner),
    body = __npc_waitWeak(body), conversation = __npc_waitWeak(conversation),
    affinity = affinity ~= nil and __npc_waitWeak(affinity) or nil,
    observe = observe, clock = clock, interval = interval, timeout = timeout, startedAt = now,
    lastClock = now, nextDueElapsed = 0, observations = 0, cancelled = false }
  if not __npc_waitOwner(d, j, true) then return 3 end
  local bindings = luajava.newInstance("javax.script.SimpleBindings")
  local queued
  bindings:put("_npcWaitPoll", function(owner, token) return _npcWaitPoll(owner, token, queued) end)
  bindings:put("_npcWaitComplete", _npcWaitComplete)
  local queue = __npc_waitQueue(d)
  local position = queue:size()
  d:addDelayedConditionFollowUpHook(nil,
    luajava.newInstance("org.schema.game.common.data.player.dialog.DialogTextEntryHookLua", "_npcWaitPoll", {generation}),
    luajava.newInstance("org.schema.game.common.data.player.dialog.DialogTextEntryHookLua", "_npcWaitComplete", {generation}), bindings)
  queued = __npc_waitWeak(queue:get(position))
  j.queued = queued
  bag.jobs[generation] = j
  bag.pending = bag.pending + 1
  bag.active = generation
  return -1
end
function _npcWaitStart(d, generation, observe, interval, timeout, clock)
  local ok, code = pcall(__npc_waitStart, d, generation, observe, interval, timeout, clock or __npc_waitClock)
  return ok and code or 2
end
function _npcWaitCancel(d)
  local bag = __npc_waitOwners:get(d)
  local j = bag and bag.jobs[bag.active]
  if j ~= nil then j.cancelled = true; return true end
  return false
end
function _npcWaitInspect(d)
  local bag = __npc_waitOwners:get(d)
  if bag == nil then return { pending = 0, receipts = {}, receiptOrder = {}, active = nil } end
  local snapshot = { pending = bag.pending, active = bag.active, receipts = {}, receiptOrder = {} }
  for _, generation in ipairs(bag.receiptOrder) do
    local receipt = bag.receipts[generation]
    snapshot.receiptOrder[#snapshot.receiptOrder + 1] = generation
    snapshot.receipts[generation] = { generation = receipt.generation, code = receipt.code, reason = receipt.reason,
      observations = receipt.observations, navigation = receipt.navigation }
  end
  return snapshot
end`;
}
