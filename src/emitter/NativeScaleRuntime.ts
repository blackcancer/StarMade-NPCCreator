/** Original Lua-only bounded native graph adapter; no external Java sources or added JAR. */
export function emitNativeScaleRuntime(): string {
  return `-- NPCC_ITERATIVE_GRAPH_RUNTIME_V1
local __npc_scaleClasses = luajava.bindClass("java.lang.Class")
local __npc_scaleArray = luajava.bindClass("java.lang.reflect.Array")
local __npc_scaleObject = __npc_scaleClasses:forName("java.lang.Object")
local __npc_scaleState = __npc_scaleClasses:forName("org.schema.schine.ai.stateMachines.State")
local __npc_scaleFSM = __npc_scaleClasses:forName("org.schema.schine.ai.stateMachines.FiniteStateMachine")
local __npc_scaleEntry = __npc_scaleClasses:forName("org.schema.game.common.data.player.dialog.DialogStateMachineFactoryEntry")
local __npc_scaleFactory = __npc_scaleClasses:forName("org.schema.game.common.data.player.dialog.DialogStateMachineFactory")
local __npc_scaleAbstract = __npc_scaleClasses:forName("org.schema.game.common.data.player.dialog.AbstractFSMFactory")
local __npc_scaleVoid = __npc_scaleClasses:forName("org.schema.game.common.data.player.dialog.VoidState")
local function __npc_scaleField(owner, name, expectedType, modifiers)
  local field = __npc_scaleClasses.getDeclaredField(owner, name)
  if expectedType ~= nil and (field:getType() ~= expectedType or field:getModifiers() ~= modifiers) then error("SCALE_NATIVE_FIELD_ABI_MISMATCH", 0) end
  field:setAccessible(true)
  return field
end
local function __npc_scaleMethod(owner, name, arguments)
  local method = __npc_scaleClasses.getDeclaredMethod(owner, name, arguments)
  method:setAccessible(true)
  return method
end
local function __npc_scaleArguments(values, count)
  local array = __npc_scaleArray:newInstance(__npc_scaleObject, count)
  for index = 1, count do __npc_scaleArray:set(array, index - 1, values[index]) end
  return array
end
local __npc_scaleMap = __npc_scaleClasses:forName("it.unimi.dsi.fastutil.objects.Object2ObjectOpenHashMap")
local __npc_scaleList = __npc_scaleClasses:forName("it.unimi.dsi.fastutil.objects.ObjectArrayList")
local __npc_scaleStateField, __npc_scaleChildren, __npc_scaleAnswers = __npc_scaleField(__npc_scaleEntry, "s", __npc_scaleState, 2), __npc_scaleField(__npc_scaleEntry, "childs", __npc_scaleList, 18), __npc_scaleField(__npc_scaleEntry, "awnsers", __npc_scaleMap, 2)
local __npc_scaleDirect = __npc_scaleField(__npc_scaleFactory, "directStates", __npc_scaleMap, 2)
local __npc_scaleInit = __npc_scaleField(__npc_scaleState, "init", luajava.bindClass("java.lang.Boolean").TYPE, 2)
local __npc_scaleSimple = __npc_scaleMethod(__npc_scaleEntry, "simpleAdd", {__npc_scaleState, __npc_scaleState, __npc_scaleEntry, __npc_scaleClasses:forName("[Ljava.lang.Object;"), __npc_scaleAbstract, __npc_scaleClasses:forName("javax.script.Bindings")})
local __npc_scaleHook = __npc_scaleMethod(__npc_scaleEntry, "hookAdd", {__npc_scaleState, __npc_scaleState, __npc_scaleEntry, luajava.bindClass("java.lang.Integer").TYPE, __npc_scaleAbstract, __npc_scaleClasses:forName("javax.script.Bindings")})
local __npc_scaleCreate = __npc_scaleMethod(__npc_scaleFactory, "create", {__npc_scaleState})
local __npc_scaleInitMethod = __npc_scaleClasses.getMethod(__npc_scaleVoid, "initRecusively", {__npc_scaleFSM})
local __npc_scaleMachineMethod = __npc_scaleClasses.getMethod(__npc_scaleVoid, "setMachineRecusively", {__npc_scaleFSM})
local function __npc_scaleAdapter(base, name, methods)
  local handler = __npc_scaleClasses:forName("java.lang.reflect.InvocationHandler")
  local invoke = __npc_scaleClasses.getMethod(handler, "invoke", {__npc_scaleObject, __npc_scaleClasses:forName("java.lang.reflect.Method"), __npc_scaleClasses:forName("[Ljava.lang.Object;")})
  local matchers = luajava.bindClass("net.bytebuddy.matcher.ElementMatchers")
  local calls = luajava.bindClass("net.bytebuddy.implementation.MethodCall")
  local assigner = luajava.bindClass("net.bytebuddy.implementation.bytecode.assign.Assigner")
  local typing = luajava.bindClass("net.bytebuddy.implementation.bytecode.assign.Assigner$Typing")
  local loader = __npc_scaleClasses.getClassLoader(base)
  local found, result = pcall(function() return __npc_scaleClasses:forName(name, false, loader) end)
  if not found then
    if not tostring(result):find("java.lang.ClassNotFoundException", 1, true) then error(result, 0) end
    local versions = luajava.bindClass("net.bytebuddy.ClassFileVersion")
    local builder = luajava.newInstance("net.bytebuddy.ByteBuddy", versions.JAVA_V8):subclass(base):name(name):defineField("npccHandler", handler, 1)
      :defineField("npccAbi", __npc_scaleClasses:forName("java.lang.String"), 25):value("npcc-iterative-graph/v1")
    for _, method in ipairs(methods) do
      local implementation = calls:invoke(invoke):onField("npccHandler"):withThis():withReference({method}):withArgumentArray():withAssigner(assigner.DEFAULT, typing.DYNAMIC)
      builder = builder:method(matchers:is(method)):intercept(implementation)
    end
    local handles = luajava.bindClass("java.lang.invoke.MethodHandles")
    local strategies = luajava.bindClass("net.bytebuddy.dynamic.loading.ClassLoadingStrategy$UsingLookup")
    result = builder:make():load(loader, strategies:of(handles:privateLookupIn(base, handles:lookup()))):getLoaded()
  end
  local handlerField = __npc_scaleField(result, "npccHandler")
  local marker = __npc_scaleClasses.getDeclaredField(result, "npccAbi")
  if __npc_scaleClasses.getSuperclass(result) ~= base or __npc_scaleClasses.getClassLoader(result) ~= loader
      or handlerField:getModifiers() ~= 1 or handlerField:getType() ~= handler
      or marker:getModifiers() ~= 25 or marker:get(nil) ~= "npcc-iterative-graph/v1" then
    error("SCALE_SHARED_CLASS_ABI_MISMATCH", 0)
  end
  for _, method in ipairs(methods) do
    local owned = __npc_scaleClasses.getDeclaredMethod(result, method:getName(), method:getParameterTypes())
    if owned:getDeclaringClass() ~= result or owned:getReturnType() ~= method:getReturnType()
        or owned:getModifiers() ~= method:getModifiers() then error("SCALE_SHARED_CLASS_ABI_MISMATCH", 0) end
  end
  return result, handlerField
end
local __npc_scaleFactoryClass, __npc_scaleFactoryHandler = __npc_scaleAdapter(__npc_scaleFactory, "org.schema.game.common.data.player.dialog.NPCCreatorBoundedGraphFactoryV1", {__npc_scaleCreate})
local __npc_scaleVoidClass, __npc_scaleVoidHandler = __npc_scaleAdapter(__npc_scaleVoid, "org.schema.game.common.data.player.dialog.NPCCreatorBoundedGraphRootV1", {__npc_scaleInitMethod, __npc_scaleMachineMethod})
local function __npc_scaleBindTree(root, machine, initializing)
  -- Iterator frames keep native transition-map DFS order; never compare State
  -- with equals(), since the installed implementation compares only classes.
  local stack = {{state = root}}
  while #stack > 0 do
    local frame = stack[#stack]
    if frame.iterator == nil then
      local proceed
      if initializing then
        proceed = not __npc_scaleInit:getBoolean(frame.state)
        if proceed then __npc_scaleInit:setBoolean(frame.state, true); machine:init(frame.state) end
      else
        proceed = frame.state:getMachine() == nil
        if proceed then frame.state:setMachine(machine) end
      end
      if not proceed then stack[#stack] = nil
      else frame.iterator = frame.state:getStateData():getTransitions():values():iterator() end
    else
      if frame.iterator:hasNext() then stack[#stack + 1] = {state = frame.iterator:next()}
      else stack[#stack] = nil end
    end
  end
end
local function __npcScaleFactory(system, original, dialogObject, bindings)
  local root = luajava.new(__npc_scaleVoidClass, dialogObject)
  __npc_scaleVoidHandler:set(root, luajava.createProxy("java.lang.reflect.InvocationHandler", {
    invoke = function(instance, method, arguments)
      local name = method:getName()
      if name ~= "initRecusively" and name ~= "setMachineRecusively" then error("SCALE_UNKNOWN_ROOT_INVOCATION", 0) end
      __npc_scaleBindTree(instance, arguments[1], name == "initRecusively")
      return nil
    end
  }))
  __npc_scaleField(__npc_scaleClasses:forName("org.schema.game.common.data.player.dialog.DialogSystem"), "fromState", __npc_scaleState, 2):set(system, root)
  local ending = __npc_scaleField(__npc_scaleFactory, "thisEndState", __npc_scaleState, 2):get(original)
  local context = __npc_scaleField(__npc_scaleAbstract, "state", __npc_scaleClasses:forName("org.schema.schine.network.StateInterface"), 20):get(original)
  local replacement = luajava.new(__npc_scaleFactoryClass, dialogObject, root,
    __npc_scaleField(__npc_scaleAbstract, "resetStepState", __npc_scaleState, 20):get(original), ending,
    __npc_scaleField(__npc_scaleAbstract, "totalEndEndState", __npc_scaleState, 18):get(original), context, bindings)
  __npc_scaleFactoryHandler:set(replacement, luajava.createProxy("java.lang.reflect.InvocationHandler", {
    invoke = function(factory, method, arguments)
      if method:getName() ~= "create" then error("SCALE_UNKNOWN_FACTORY_INVOCATION", 0) end
      local direct = luajava.newInstance("it.unimi.dsi.fastutil.objects.Object2ObjectOpenHashMap")
      __npc_scaleDirect:set(factory, direct)
      local stack = {{entry = factory:getRootEntry(), from = arguments[1]}}
      while #stack > 0 do
        local frame = stack[#stack]
        if frame.children == nil then
          local state = __npc_scaleStateField:get(frame.entry)
          if state == nil then
            state = frame.entry:getState(dialogObject, context, bindings)
            __npc_scaleStateField:set(frame.entry, state)
            if frame.entry:getEntryMarking() ~= nil then direct:put(frame.entry:getEntryMarking(), state) end
          end
          frame.state = state
          if frame.code ~= nil then
            __npc_scaleHook:invoke(frame.entry, __npc_scaleArguments({frame.from, state, frame.parent, luajava.newInstance("java.lang.Integer", frame.code), factory, bindings}, 6))
          else
            __npc_scaleSimple:invoke(frame.entry, __npc_scaleArguments({frame.from, state, frame.parent, frame.answer, factory, bindings}, 6))
          end
          frame.childList = __npc_scaleChildren:get(frame.entry)
          frame.children = frame.childList:iterator()
        elseif frame.children:hasNext() then
          local child = frame.children:next()
          local answer = __npc_scaleAnswers:get(frame.entry):get(child)
          local existing = __npc_scaleStateField:get(child)
          if existing == nil then stack[#stack + 1] = {entry = child, from = frame.state, parent = frame.entry, answer = answer}
          else __npc_scaleSimple:invoke(child, __npc_scaleArguments({frame.state, existing, frame.entry, answer, factory, bindings}, 6)) end
        elseif frame.hooks == nil then
          local hook = frame.entry:getHook()
          frame.hooks = hook ~= nil and hook:getHookChilds():entrySet():iterator() or false
        elseif frame.hooks ~= false and frame.hooks:hasNext() then
          local edge = frame.hooks:next()
          local child, code = edge:getValue(), edge:getKey()
          local existing = __npc_scaleStateField:get(child)
          if existing == nil then stack[#stack + 1] = {entry = child, from = frame.state, parent = frame.entry, code = code}
          else __npc_scaleHook:invoke(child, __npc_scaleArguments({frame.state, existing, frame.entry, luajava.newInstance("java.lang.Integer", code), factory, bindings}, 6)) end
        else
          if frame.childList:isEmpty() then factory:transition(frame.state, ending, frame.state) end
          stack[#stack] = nil
        end
      end
      return ending
    end
  }))
  return replacement
end
`;
}
