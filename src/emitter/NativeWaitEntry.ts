/**
 * @fileoverview Original in-memory entry adapter for the pinned native wait ABI.
 * Factory-created states are bound only after construction. No Java source,
 * added JAR, process-wide instrumentation or state-writing fallback is used.
 * The installed LuaJ caches Java classes strongly: share one named neutral
 * adapter per engine classloader, with handlers owned only by hook instances.
 */
export function emitNativeWaitEntryRuntime(): string {
  return `-- NPCC_NEUTRAL_WAIT_ENTRY_V1
-- Pinned installed ByteBuddy/native private ABI. No agent, global rewrite or
-- fallback to the state-writing native hook. One shared class per engine loader.
local __npc_waitEntryClass, __npc_waitEntryHandlerField, __npc_waitEntryHookField, __npc_waitFactoryStateField
local function __npc_waitEntryPrepare()
  if __npc_waitEntryClass ~= nil then return end
  local classes = luajava.bindClass("java.lang.Class")
  local base = classes:forName("org.schema.game.common.data.player.dialog.DialogTextEntryHook")
  local stateClass = classes:forName("org.schema.game.common.data.player.dialog.DialogTextState")
  local stateHook = classes.getDeclaredField(stateClass, "hook")
  if classes.getName(stateHook:getType()) ~= classes.getName(base) then error("WAIT_ENTRY_ABI_MISMATCH", 0) end
  stateHook:setAccessible(true)
  local factoryEntry = classes:forName("org.schema.game.common.data.player.dialog.DialogStateMachineFactoryEntry")
  local factoryState = classes.getDeclaredField(factoryEntry, "s")
  if classes.getName(factoryState:getType()) ~= "org.schema.schine.ai.stateMachines.State" then error("WAIT_ENTRY_ABI_MISMATCH", 0) end
  factoryState:setAccessible(true)
  local invocation = classes:forName("java.lang.reflect.InvocationHandler")
  local object = classes:forName("java.lang.Object")
  local method = classes:forName("java.lang.reflect.Method")
  local array = classes:forName("[Ljava.lang.Object;")
  local handle = classes.getMethod(base, "handle", {
    classes:forName("org.schema.schine.ai.AiEntityStateInterface"), luajava.bindClass("java.lang.Boolean").TYPE })
  local invoke = classes.getMethod(invocation, "invoke", { object, method, array })
  local calls = luajava.bindClass("net.bytebuddy.implementation.MethodCall")
  -- InvocationHandlerAdapter from installed 1.9.10 assumes one interface method;
  -- newer JDKs also expose invokeDefault. Select invoke explicitly instead.
  local implementation = calls:invoke(invoke):onField("npccHandler"):withThis():withReference({handle}):withArgumentArray()
  local versions = luajava.bindClass("net.bytebuddy.ClassFileVersion")
  local matchers = luajava.bindClass("net.bytebuddy.matcher.ElementMatchers")
  local entryName = "org.schema.game.common.data.player.dialog.NPCCreatorBoundedWaitEntryV1"
  local loader = classes.getClassLoader(base)
  local found, generated = pcall(function() return classes:forName(entryName, false, loader) end)
  if not found then
    if not tostring(generated):find("java.lang.ClassNotFoundException", 1, true) then error(generated, 0) end
    local handles = luajava.bindClass("java.lang.invoke.MethodHandles")
    local strategies = luajava.bindClass("net.bytebuddy.dynamic.loading.ClassLoadingStrategy$UsingLookup")
    local lookup = handles:privateLookupIn(base, handles:lookup())
    generated = luajava.newInstance("net.bytebuddy.ByteBuddy", versions.JAVA_V8)
      :subclass(base):name(entryName):defineField("npccHandler", invocation, 1)
      :defineField("npccAbi", classes:forName("java.lang.String"), 25):value("npcc-neutral-wait-entry/v1")
      :method(matchers:is(handle)):intercept(implementation):make()
      :load(loader, strategies:of(lookup)):getLoaded()
  end
  -- Never overwrite/redefine an existing class or mutate LuaJ's global caches.
  -- Reuse only this owned version with the exact base, loader and field ABI.
  local handlerField = classes.getDeclaredField(generated, "npccHandler")
  local markerField = classes.getDeclaredField(generated, "npccAbi")
  local generatedHandle = classes.getMethod(generated, "handle", {
    classes:forName("org.schema.schine.ai.AiEntityStateInterface"), luajava.bindClass("java.lang.Boolean").TYPE })
  if not __npc_waitSame(classes.getSuperclass(generated), base)
      or not __npc_waitSame(classes.getClassLoader(generated), loader)
      or handlerField:getModifiers() ~= 1 or not __npc_waitSame(handlerField:getType(), invocation)
      or markerField:getModifiers() ~= 25 or markerField:get(nil) ~= "npcc-neutral-wait-entry/v1"
      or not __npc_waitSame(generatedHandle:getDeclaringClass(), generated) then error("WAIT_ENTRY_SHARED_CLASS_ABI_MISMATCH", 0) end
  __npc_waitEntryHookField, __npc_waitEntryHandlerField, __npc_waitEntryClass = stateHook, handlerField, generated
  __npc_waitFactoryStateField = factoryState
end
function _npcWaitBindState(state, entry)
  if type(entry) ~= "function" then error("WAIT_ENTRY_CALLBACK_REQUIRED", 0) end
  local classes = luajava.bindClass("java.lang.Class")
  if classes.getName(state:getClass()) ~= "org.schema.game.common.data.player.dialog.DialogTextState" then
    error("WAIT_ENTRY_STATE_CLASS_UNSUPPORTED", 0)
  end
  __npc_waitEntryPrepare()
  local weakState = luajava.newInstance("java.lang.ref.WeakReference", state)
  local handler = luajava.createProxy("java.lang.reflect.InvocationHandler", {
    invoke = function(instance, method, arguments)
      local owned = weakState:get()
      local d = arguments[1]
      if method:getName() ~= "handle" or arguments[2] ~= false
          or not __npc_waitSame(owned, d:getStateCurrent()) or not owned:isNewState() then
        error("WAIT_ENTRY_INVOCATION_MISMATCH", 0)
      end
      local ok, code = pcall(entry, d)
      if not ok or type(code) ~= "number" or code % 1 ~= 0 or code < -1 or code > 3 then code = 2 end
      -- The adapter owns integer routing; it never invokes native super.handle.
      -- Failure propagates to the engine instead of an absorbed false success.
      owned:stateTransition(__npc_waitTransition.DIALOG_HOOK, code)
      return nil
    end
  })
  local arguments = luajava.bindClass("java.lang.reflect.Array"):newInstance(classes:forName("java.lang.Object"), 0)
  local replacement = luajava.new(__npc_waitEntryClass, entry, arguments, "NONE", "NONE", nil, nil,
    luajava.newInstance("javax.script.SimpleBindings"))
  __npc_waitEntryHandlerField:set(replacement, handler)
  __npc_waitEntryHookField:set(state, replacement)
end
function _npcWaitBindEntry(entry, bindings, descriptor)
  local classes = luajava.bindClass("java.lang.Class")
  if classes.getName(entry:getClass()) ~= "org.schema.game.common.data.player.dialog.TextEntry"
      or classes.getName(descriptor:getClass()) ~= "org.schema.game.common.data.player.dialog.DialogTextEntryHookLua" then
    error("WAIT_ENTRY_DESCRIPTOR_UNSUPPORTED", 0)
  end
  __npc_waitEntryPrepare()
  local state = __npc_waitFactoryStateField:get(entry)
  if state == nil then error("WAIT_ENTRY_FACTORY_NOT_CONSTRUCTED", 0) end
  if not __npc_waitSame(state:getStateData():getOutput(__npc_waitTransition.DIALOG_HOOK, -1), state) then
    error("WAIT_ENTRY_PENDING_ROUTE_REQUIRED", 0)
  end
  for code = 0, 3 do
    if state:getStateData():getOutput(__npc_waitTransition.DIALOG_HOOK, code) == nil then error("WAIT_ENTRY_OUTCOME_ROUTE_REQUIRED", 0) end
  end
  _npcWaitBindState(state, bindings:get(descriptor:getHandleFunction()))
end
`;
}
