import java.lang.reflect.Constructor;
import java.util.Arrays;
import javax.script.SimpleBindings;
import org.luaj.vm2.LuaFunction;
import org.luaj.vm2.Varargs;
import org.schema.game.common.data.player.dialog.DialogTextEntryHook;
import org.schema.game.common.data.player.dialog.DialogTextEntryHookLua;

/** Isolated installed-JAR probe: no server, world, entity or player is created. */
public final class EngineContractFixture {
  private EngineContractFixture() { }

  public static void main(String[] args) {
    verifiesDescriptorAndIndependentReactionMaps();
    verifiesRuntimeArgumentDomain();
    System.out.println("ENGINE_CONTRACT_FIXTURE_COMPLETE");
  }

  private static void verifiesDescriptorAndIndependentReactionMaps() {
    Constructor<?> constructor = DialogTextEntryHookLua.class.getDeclaredConstructors()[0];
    require(constructor.isVarArgs(), "descriptor constructor must be JVM varargs");

    Object[] expected = { Integer.valueOf(-1), Boolean.TRUE, Double.valueOf(1.5d), "text" };
    DialogTextEntryHookLua first = new DialogTextEntryHookLua("shared_function", expected);
    DialogTextEntryHookLua second = new DialogTextEntryHookLua("shared_function", new Object[0]);
    require("shared_function".equals(first.getHandleFunction()), "function name must survive construction");
    require(Arrays.equals(expected, first.getArguments()), "single argument array must be preserved");
    require("NONE".equals(first.getStartState()) && "NONE".equals(first.getEndState()), "default markers must be NONE");
    first.setStartState("start");
    first.setEndState("end");
    require("start".equals(first.getStartState()) && "end".equals(first.getEndState()), "markers must be mutable strings");
    first.getHookChilds().put(7, null);
    require(first.getHookChilds().containsKey(7), "first hook map must accept a reaction key");
    require(!second.getHookChilds().containsKey(7), "separate descriptors must not share reaction maps");
  }

  private static void verifiesRuntimeArgumentDomain() {
    LuaFunction noOp = new LuaFunction() {
      @Override public Varargs invoke(Varargs ignored) { return NONE; }
    };
    for (Object valid : new Object[] { Integer.valueOf(1), Boolean.FALSE, Double.valueOf(2.5d), "ok" }) {
      new DialogTextEntryHook(noOp, new Object[] { valid }, "NONE", "NONE", null, null, new SimpleBindings());
    }
    expectIllegalArgument(noOp, new Object[] { Long.valueOf(1L) });
    expectIllegalArgument(noOp, new Object[] { new Object[] { Integer.valueOf(1) } });
    expectNullPointer(noOp);
  }

  private static void expectIllegalArgument(LuaFunction function, Object[] values) {
    try {
      new DialogTextEntryHook(function, values, "NONE", "NONE", null, null, new SimpleBindings());
      throw new AssertionError("unsupported argument must be rejected");
    } catch (IllegalArgumentException expected) { }
  }

  private static void expectNullPointer(LuaFunction function) {
    try {
      new DialogTextEntryHook(function, new Object[] { null }, "NONE", "NONE", null, null, new SimpleBindings());
      throw new AssertionError("null argument must fail during diagnostic");
    } catch (NullPointerException expected) { }
  }

  private static void require(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }
}
