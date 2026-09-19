import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.Collections;
import javax.script.SimpleBindings;
import org.junit.Assert;
import org.luaj.vm2.Globals;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.schema.game.common.data.player.dialog.DialogTextEntryHook;
import org.schema.schine.ai.stateMachines.State;
import org.schema.schine.ai.stateMachines.Transition;

/** Original API-only native guard test. No proprietary implementation is copied. */
public final class HookResultGuardFixture {
  private HookResultGuardFixture() { }

  public static void main(String[] args) throws Exception {
    if (args.length != 1) throw new IllegalArgumentException("expected one guarded Lua path");
    new HookResultGuardFixture().verify(args[0]);
    System.out.println("HOOK_RESULT_GUARD_FIXTURE_COMPLETE");
  }

  private void verify(String path) throws Exception {
    Globals lua = JsePlatform.standardGlobals();
    lua.load(new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8), "guarded-hook.lua").call();
    lua.set("probe_calls", LuaValue.ZERO);
    int[][] accepted = { { 0, -1 }, { 7, Integer.MIN_VALUE, Integer.MAX_VALUE } };
    for (int index = 0; index < accepted.length; index++) {
      String name = "__npc_result_" + (index + 1);
      for (int code : accepted[index]) {
        lua.set("probe_result", LuaValue.valueOf(code));
        NativeHookFixture.FixtureAi ai = NativeHookFixture.fixtureAiForProbe(false);
        invoke(lua, name, ai);
        Assert.assertEquals(Transition.DIALOG_HOOK, recorded(ai, "transition"));
        Assert.assertEquals(code, recorded(ai, "subId"));
        Assert.assertEquals(Arrays.asList("guard-start", "guard-end"), ai.conversationStates);
      }
      for (String expression : new String[] { "nil", "true", "false", "'0'", "'7'", "1.9", "0/0", "1/0", "-1/0", "2147483648", "-2147483649", "99", "{}", "function() end" }) {
        lua.load("probe_error = false; probe_result = " + expression).call();
        rejects(lua, name);
      }
      // A mapped result of another attachment must not become valid here.
      lua.set("probe_result", LuaValue.valueOf(accepted[1 - index][0]));
      rejects(lua, name);
      lua.set("probe_error", LuaValue.TRUE);
      rejects(lua, name);
      lua.set("probe_error", LuaValue.FALSE);
    }
  }

  private static void rejects(Globals lua, String name) throws Exception {
    int before = lua.get("probe_calls").checkint();
    // This existing fixture throws an FSM exception on ANY attempted transition.
    // A leaked result therefore terminates this subprocess, without completion.
    NativeHookFixture.FixtureAi ai = NativeHookFixture.fixtureAiForProbe(true);
    invoke(lua, name, ai);
    Assert.assertNull(recorded(ai, "transition"));
    Assert.assertEquals(Collections.singletonList("guard-start"), ai.conversationStates);
    Assert.assertEquals("guard must invoke the action once, without retry", before + 1, lua.get("probe_calls").checkint());
  }

  private static void invoke(Globals lua, String name, NativeHookFixture.FixtureAi ai) {
    DialogTextEntryHook hook = new DialogTextEntryHook(lua.get(name).checkfunction(), new Object[] { 11 }, "guard-start", "guard-end", null, null, new SimpleBindings());
    hook.handle(ai, false);
    Assert.assertEquals("native bound argument", 11, lua.get("probe_seen").checkint());
  }

  private static Object recorded(NativeHookFixture.FixtureAi ai, String name) throws Exception {
    State recorder = ai.getStateCurrent();
    Field field = recorder.getClass().getDeclaredField(name);
    field.setAccessible(true);
    return field.get(recorder);
  }
}
