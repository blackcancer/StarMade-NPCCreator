import java.lang.reflect.Constructor;
import java.util.Arrays;
import javax.script.SimpleBindings;
import org.luaj.vm2.LuaFunction;
import org.luaj.vm2.Varargs;
import org.schema.game.common.data.player.dialog.DialogTextEntryHook;
import org.schema.game.common.data.player.dialog.DialogTextEntryHookLua;
import org.schema.game.common.data.player.dialog.DialogStateMachineFactoryEntry;
import org.schema.schine.ai.AiEntityStateInterface;
import org.schema.schine.ai.stateMachines.State;
import org.schema.schine.network.StateInterface;

/** Isolated installed-JAR probe: no server, world, entity or player is created. */
public final class EngineContractFixture {
  private EngineContractFixture() { }

  public static void main(String[] args) {
    verifiesDescriptorAndIndependentReactionMaps();
    verifiesRuntimeArgumentDomain();
    verifiesNativeConditionAndTwoHookGraph();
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

  private static void verifiesNativeConditionAndTwoHookGraph() {
    LuaFunction trueCondition = new LuaFunction() {
      @Override public Varargs invoke(Varargs ignored) { return TRUE; }
    };
    DialogTextEntryHook conditionHook = new DialogTextEntryHook(
        trueCondition, new Object[0], "NONE", "NONE", null, null, new SimpleBindings());
    require(conditionHook.handleAsCondition(null), "native condition handler must return its Lua boolean");

    DialogTextEntryHookLua firstHook = new DialogTextEntryHookLua("shared_function", new Object[0]);
    DialogTextEntryHookLua secondHook = new DialogTextEntryHookLua("shared_function", new Object[0]);
    FixtureEntry firstNode = new FixtureEntry();
    FixtureEntry secondNode = new FixtureEntry();
    FixtureEntry firstTarget = new FixtureEntry();
    FixtureEntry secondTarget = new FixtureEntry();
    firstNode.setHook(firstHook);
    secondNode.setHook(secondHook);
    firstNode.addReaction(firstHook, 0, firstTarget);
    secondNode.addReaction(secondHook, 0, secondTarget);
    require(firstHook.getHookChilds().get(0) == firstTarget, "first native graph binds its own target");
    require(secondHook.getHookChilds().get(0) == secondTarget, "second native graph binds its own target");
    require(firstHook.getHookChilds().get(0) != secondHook.getHookChilds().get(0), "two-hook graph must not cross-wire targets");

    // This is deliberately a non-FSM call: native handle catches the null-state
    // failure. It proves only that the method is invoked, not a transition.
    conditionHook.handle(null, true);
  }

  private static final class FixtureEntry extends DialogStateMachineFactoryEntry {
    @Override public State getState(AiEntityStateInterface ai, StateInterface state, javax.script.Bindings bindings) {
      return null;
    }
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
