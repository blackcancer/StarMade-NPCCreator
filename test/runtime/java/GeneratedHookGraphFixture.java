import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import javax.script.SimpleBindings;
import org.junit.Assert;
import org.luaj.vm2.Globals;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.lib.jse.CoerceJavaToLua;
import org.luaj.vm2.lib.jse.CoerceLuaToJava;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.schema.game.common.data.player.dialog.DialogSystem;
import org.schema.game.common.data.player.dialog.DialogTextEntryHook;
import org.schema.game.common.data.player.dialog.DialogTextState;
import org.schema.schine.ai.stateMachines.State;
import org.schema.schine.ai.stateMachines.Transition;

/**
 * Original generated-Lua acceptance fixture using only installed StarMade APIs.
 * Construction and reaction edges are native. Action transitions are recorded by
 * the existing isolated FixtureAi: no server, entity, database or world is started.
 * No external Java implementation is copied into this test.
 */
public final class GeneratedHookGraphFixture {
  private GeneratedHookGraphFixture() { }

  public static void main(String[] args) throws Exception {
    if (args.length != 1) throw new IllegalArgumentException("expected one generated Lua path");
    new GeneratedHookGraphFixture().verify(args[0]);
    System.out.println("GENERATED_HOOK_GRAPH_ASSERTIONS_COMPLETE nodes=7 reactions=4 arguments=11,22 results=0,-1");
    System.out.println("GENERATED_HOOK_GRAPH_FIXTURE_COMPLETE");
  }

  private void verify(String path) throws Exception {
    NativeHookFixture.FixtureAi ai = NativeHookFixture.fixtureAiForProbe(false);
    Globals lua = JsePlatform.standardGlobals();
    lua.load(new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8), "generated-hook-graph.lua").call();
    SimpleBindings bindings = new SimpleBindings();
    for (LuaValue key : lua.keys()) {
      if (lua.get(key).isfunction()) bindings.put(key.tojstring(), lua.get(key));
    }
    DialogSystem system = (DialogSystem) CoerceLuaToJava.coerce(lua.get("create").call(
        CoerceJavaToLua.coerce(ai), CoerceJavaToLua.coerce(bindings)), DialogSystem.class);
    Assert.assertNotNull("native factory must construct the graph", system.getMainState());
    Map<String, State> nodes = namedNodes(system.getMainState());
    Assert.assertEquals(7, nodes.size());
    for (String name : new String[] { "root", "first", "second", "first_yes", "first_no", "second_yes", "second_no" }) {
      Assert.assertTrue("missing native node " + name, nodes.get(name) instanceof DialogTextState);
    }
    checkReaction(nodes, "first", 0, "first_yes");
    checkReaction(nodes, "first", -1, "first_no");
    checkReaction(nodes, "second", 0, "second_yes");
    checkReaction(nodes, "second", -1, "second_no");
    Assert.assertNotSame(hook(nodes.get("first")), hook(nodes.get("second")));
    Assert.assertTrue(nodes.get("root").getStateData().getTransitions().containsValue(nodes.get("first")));
    Assert.assertTrue(nodes.get("root").getStateData().getTransitions().containsValue(nodes.get("second")));
    for (int result : new int[] { 0, -1 }) {
      lua.set("probe_result", LuaValue.valueOf(result));
      checkAction(hook(nodes.get("first")), ai, lua, 11, result);
      checkAction(hook(nodes.get("second")), ai, lua, 22, result);
    }
  }

  /** Traverse actual native edges; this also works for UI output without markings. */
  private static Map<String, State> namedNodes(State initial) {
    Map<String, State> named = new LinkedHashMap<String, State>();
    Set<State> seen = Collections.newSetFromMap(new IdentityHashMap<State, Boolean>());
    ArrayDeque<State> pending = new ArrayDeque<State>();
    pending.add(initial);
    while (!pending.isEmpty()) {
      State state = pending.removeFirst();
      if (!seen.add(state)) continue;
      if (state instanceof DialogTextState) {
        String text = String.valueOf(((DialogTextState) state).getMessage()[0]);
        if (text.startsWith("probe ")) named.put(text.substring(6), state);
      }
      pending.addAll(state.getStateData().getTransitions().values());
    }
    return named;
  }

  private static void checkReaction(Map<String, State> nodes, String from, int result, String to) throws Exception {
    Assert.assertSame(from + " result=" + result, nodes.get(to), nodes.get(from).getStateData().getOutput(Transition.DIALOG_HOOK, result));
  }

  private static DialogTextEntryHook hook(State state) throws Exception {
    Field field = DialogTextState.class.getDeclaredField("hook");
    field.setAccessible(true);
    return (DialogTextEntryHook) field.get(state);
  }

  private static void checkAction(DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai, Globals lua, int argument, int result) throws Exception {
    hook.handle(ai, false);
    Assert.assertEquals(argument, lua.get("probe_seen").checkint());
    State recorder = ai.getStateCurrent();
    Field transition = recorder.getClass().getDeclaredField("transition");
    transition.setAccessible(true);
    Field subId = recorder.getClass().getDeclaredField("subId");
    subId.setAccessible(true);
    Assert.assertEquals(Transition.DIALOG_HOOK, transition.get(recorder));
    Assert.assertEquals(result, subId.getInt(recorder));
  }
}
