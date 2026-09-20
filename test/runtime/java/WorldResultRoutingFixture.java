import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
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

/** Original API-only graph/routing test. Game effect methods are STUBBED in Lua. */
public final class WorldResultRoutingFixture {
  private WorldResultRoutingFixture() { }

  public static void main(String[] args) throws Exception {
    if (args.length != 2) throw new IllegalArgumentException("expected Lua path and world method");
    new WorldResultRoutingFixture().verify(args[0], args[1]);
    System.out.println("WORLD_RESULT_ROUTING_FIXTURE_COMPLETE");
  }

  private void verify(String path, String method) throws Exception {
    Map<String, int[]> expected = new LinkedHashMap<String, int[]>();
    expected.put("activateBlock", new int[] { 0, 1, -1 });
    expected.put("activateBlockSwitch", new int[] { 0, -1 });
    expected.put("moveTo", new int[] { -1 });
    expected.put("giveGravity", new int[] { 0, 1, -1 });
    expected.put("destroyShip", new int[] { 1, -1 });
    expected.put("callTutorial", new int[] { 0 });
    expected.put("giveType", new int[] { 0, -1 });
    expected.put("hireConverationPartner", new int[] { 0, -2, -3 });
    expected.put("unhireConverationPartner", new int[] { 0, -1 });
    expected.put("spawnCrew", new int[] { 0, -1, -2 });
    expected.put("giveMetaItem", new int[] { 0, -1, -2 });
    for (String equipment : new String[] { "giveLaserWeapon", "giveSniperRifle", "giveRocketLauncher", "giveHelmet", "giveHealingBeam", "givePowerSupplyBeam", "giveMarkerBeam", "giveTransporterMarkerBeam", "giveGrappleBeam", "giveTorchBeam", "giveBuildProhibiter", "giveFlashLight" }) {
      expected.put(equipment, new int[] { 0, -1, -2 });
    }
    if (!expected.containsKey(method)) throw new IllegalArgumentException("unknown fixture world method");
    NativeHookFixture.FixtureAi ai = NativeHookFixture.fixtureAiForProbe(false);
    Globals lua = JsePlatform.standardGlobals();
    lua.load(new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8), "world-routing.lua").call();
    SimpleBindings bindings = new SimpleBindings();
    for (LuaValue key : lua.keys()) {
      if (lua.get(key).isfunction()) bindings.put(key.tojstring(), lua.get(key));
    }
    DialogSystem graph = (DialogSystem) CoerceLuaToJava.coerce(lua.get("create").call(CoerceJavaToLua.coerce(ai), CoerceJavaToLua.coerce(bindings)), DialogSystem.class);
    Field hookField = DialogTextState.class.getDeclaredField("hook");
    hookField.setAccessible(true);
    // Native mainState is a wrapper/end state, not necessarily the authored root.
    List<State> actions = new ArrayList<State>();
    Set<State> seen = Collections.newSetFromMap(new IdentityHashMap<State, Boolean>());
    ArrayDeque<State> pending = new ArrayDeque<State>();
    pending.add(graph.getMainState());
    while (!pending.isEmpty()) {
      State state = pending.removeFirst();
      if (!seen.add(state)) continue;
      if (state instanceof DialogTextState && hookField.get(state) != null) actions.add(state);
      pending.addAll(state.getStateData().getTransitions().values());
    }
    Assert.assertEquals("one generated world action", 1, actions.size());
    State action = actions.get(0);
    DialogTextEntryHook hook = (DialogTextEntryHook) hookField.get(action);
    for (int code : expected.get(method)) {
      State destination = action.getStateData().getOutput(Transition.DIALOG_HOOK, code);
      Assert.assertTrue("source-declared result must have a text destination", destination instanceof DialogTextState);
      Assert.assertNotSame(action, destination);
      Assert.assertNull("terminal result must not repeat the world effect", hookField.get(destination));
      lua.set("probe_result", LuaValue.valueOf(code));
      lua.set("probe_calls", LuaValue.ZERO);
      hook.handle(ai, false);
      Assert.assertEquals(1, lua.get("probe_calls").checkint());
      State recorder = ai.getStateCurrent();
      Field transition = recorder.getClass().getDeclaredField("transition");
      transition.setAccessible(true);
      Assert.assertEquals(Transition.DIALOG_HOOK, transition.get(recorder));
      Field subId = recorder.getClass().getDeclaredField("subId");
      subId.setAccessible(true);
      Assert.assertEquals(code, subId.getInt(recorder));
    }
  }
}
