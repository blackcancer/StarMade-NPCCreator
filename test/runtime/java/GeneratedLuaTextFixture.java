import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.lang.reflect.Field;
import javax.script.Compilable;
import javax.script.ScriptEngineManager;
import javax.script.SimpleBindings;
import org.junit.Assert;
import org.luaj.vm2.Globals;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.lib.jse.CoerceJavaToLua;
import org.luaj.vm2.lib.jse.CoerceLuaToJava;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.schema.common.util.StringTools;
import org.schema.game.common.data.player.dialog.PlayerConversation;
import org.schema.game.common.data.player.dialog.AICreatureDialogAI;
import org.schema.game.common.data.player.dialog.DialogTextState;
import org.schema.schine.ai.stateMachines.State;
import org.schema.schine.ai.stateMachines.Transition;

/** Original API-only checks; no StarMade source implementation is embedded. */
public final class GeneratedLuaTextFixture {
  private GeneratedLuaTextFixture() { }

  /** Use the same compiled-script/bindings path as native DialogSystem.load. */
  public static Object evaluateScriptEngine(String source) throws Exception {
    Compilable engine = (Compilable) new ScriptEngineManager().getEngineByName("luaj");
    return engine.compile(source).eval(new SimpleBindings());
  }

  public static void main(String[] args) throws Exception {
    if (args.length != 1) throw new IllegalArgumentException("expected one generated Lua path");
    new GeneratedLuaTextFixture().verify(args[0]);
    System.out.println("GENERATED_LUA_TEXT_FIXTURE_COMPLETE");
  }

  /** Assert the result emitted by the installed hook, not a test-selected edge. */
  public static void enterAndAssert(State entry, AICreatureDialogAI ai, int expected) throws Exception {
    State recorder = ai.getStateCurrent();
    Field transition = recorder.getClass().getDeclaredField("transition");
    Field subId = recorder.getClass().getDeclaredField("subId");
    transition.setAccessible(true);
    subId.setAccessible(true);
    transition.set(recorder, null);
    subId.setInt(recorder, -999);
    Assert.assertTrue(entry.onEnter());
    Assert.assertEquals("missing native transition", Transition.DIALOG_HOOK, transition.get(recorder));
    Assert.assertEquals("wrong native branch result", expected, subId.getInt(recorder));
  }

  /** Assert native descriptor identity without relying on Lua userdata equality. */
  public static void assertIndependentHooks(State first, State second) throws Exception {
    Field field = DialogTextState.class.getDeclaredField("hook");
    field.setAccessible(true);
    Object firstHook = field.get(first), secondHook = field.get(second);
    Assert.assertNotNull("first native hook", firstHook);
    Assert.assertNotNull("second native hook", secondHook);
    Assert.assertNotSame("attachments must own independent native descriptors", firstHook, secondHook);
  }

  private void verify(String path) throws Exception {
    Globals lua = JsePlatform.standardGlobals();
    lua.set("native", CoerceJavaToLua.coerce(NativeHookFixture.fixtureAiForProbe(false)));
    lua.set("nativeOther", CoerceJavaToLua.coerce(NativeHookFixture.fixtureAiForProbe(false)));
    LuaValue cases = lua.load(new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8), "generated-text.lua").call();
    Assert.assertTrue("header content must never execute", lua.get("injected").isnil());
    Assert.assertTrue("the generated text corpus must not be empty", cases.length() > 0);
    for (int index = 1; index <= cases.length(); index++) {
      LuaValue row = cases.get(index);
      Object[] message = (Object[]) CoerceLuaToJava.coerce(row.get(1), Object[].class);
      String expected = row.get(2).checkjstring();
      Assert.assertEquals("conversation case " + index, expected, PlayerConversation.getFormatedMessage(message.clone()));
      Assert.assertEquals("server message case " + index, expected, StringTools.getFormatedMessage(message.clone()));
    }
    Object[] empty = (Object[]) CoerceLuaToJava.coerce(lua.load("return native:format()", "empty-arity").call(), Object[].class);
    Assert.assertArrayEquals(new Object[] { null }, empty);
    Object[] overflow = (Object[]) CoerceLuaToJava.coerce(lua.load("return native:format('text', 'A', 'B', 'C', 'D', 'E', 'F')", "overflow-arity").call(), Object[].class);
    Assert.assertArrayEquals(new Object[] { "text", "A", "B", "C", "D", "E" }, overflow);
  }
}
