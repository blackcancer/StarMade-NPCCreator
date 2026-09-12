import java.lang.reflect.Constructor;
import java.util.Arrays;
import javax.script.SimpleBindings;
import org.junit.Assert;
import org.luaj.vm2.LuaFunction;
import org.luaj.vm2.LuaValue;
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
    if (args.length == 0) {
      verifiesDescriptorAndIndependentReactionMaps();
      verifiesRuntimeArgumentDomain();
      verifiesNativeConditionAndTwoHookGraph();
      System.out.println("ENGINE_CONTRACT_ASSERTIONS_COMPLETE");
      System.out.println("ENGINE_CONTRACT_FIXTURE_COMPLETE");
      return;
    }
    if (args.length == 1 && "--expected-failure".equals(args[0])) {
      coversExpectedFailurePaths();
      System.out.println("ENGINE_CONTRACT_EXPECTED_FAILURE_ASSERTIONS_COMPLETE");
      System.out.println("ENGINE_CONTRACT_EXPECTED_FAILURE_COMPLETE");
      return;
    }
    throw new IllegalArgumentException("unsupported fixture mode");
  }

  private static void verifiesDescriptorAndIndependentReactionMaps() {
    Constructor<?> constructor = DialogTextEntryHookLua.class.getDeclaredConstructors()[0];
    require(constructor.isVarArgs(), "descriptor constructor must be JVM varargs");

    Object[] expected = { Integer.valueOf(-1), Boolean.TRUE, Double.valueOf(1.5d), "text" };
    DialogTextEntryHookLua first = new DialogTextEntryHookLua("shared_function", expected);
    DialogTextEntryHookLua second = new DialogTextEntryHookLua("shared_function", new Object[0]);
    require("shared_function".equals(first.getHandleFunction()), "function name must survive construction");
    require(Arrays.equals(expected, first.getArguments()), "single argument array must be preserved");
    Assert.assertEquals("NONE", first.getStartState());
    Assert.assertEquals("NONE", first.getEndState());
    first.setStartState("start");
    first.setEndState("end");
    Assert.assertEquals("start", first.getStartState());
    Assert.assertEquals("end", first.getEndState());
    first.getHookChilds().put(7, null);
    require(first.getHookChilds().containsKey(7), "first hook map must accept a reaction key");
    Assert.assertEquals(false, second.getHookChilds().containsKey(7));
  }

  private static void verifiesRuntimeArgumentDomain() {
    LuaFunction noOp = new NoOpFunction();
    noOp.invoke(LuaValue.NONE);
    Assert.assertEquals(0, noOp.invoke(LuaValue.NONE).narg());
    constructsSupportedArguments(noOp, new Object[] { Integer.valueOf(1), Boolean.FALSE, Double.valueOf(2.5d), "ok" });
    constructsSupportedArguments(noOp, new Object[0]);
    verifiesArgumentAcceptance(noOp, new Object[] { Long.valueOf(1L) }, false);
    verifiesArgumentAcceptance(noOp, new Object[] { new Object[] { Integer.valueOf(1) } }, false);
    verifiesArgumentAcceptance(noOp, new Object[] { null }, false);
    verifiesArgumentAcceptance(noOp, new Object[] { Integer.valueOf(1) }, true);
  }

  private static void verifiesNativeConditionAndTwoHookGraph() {
    LuaFunction trueCondition = new TrueFunction();
    DialogTextEntryHook conditionHook = new DialogTextEntryHook(
        trueCondition, new Object[0], "NONE", "NONE", null, null, new SimpleBindings());
    require(conditionHook.handleAsCondition(null), "native condition handler must return its Lua boolean");
    DialogTextEntryHook falseConditionHook = new DialogTextEntryHook(
        new FalseFunction(), new Object[0], "NONE", "NONE", null, null, new SimpleBindings());
    Assert.assertFalse("native condition handler must preserve Lua false", falseConditionHook.handleAsCondition(null));
    Assert.assertFalse("native condition handler must accept Lua booleans", rejectsCondition(new TrueFunction()));
    Assert.assertTrue("native condition handler must reject integer results", rejectsCondition(new IntegerFunction()));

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
    Assert.assertSame(firstTarget, firstHook.getHookChilds().get(0));
    Assert.assertSame(secondTarget, secondHook.getHookChilds().get(0));
    Assert.assertNotSame(firstHook.getHookChilds().get(0), secondHook.getHookChilds().get(0));

    // This is deliberately a non-FSM call: native handle catches the null-state
    // failure. It proves only that the method is invoked, not a transition.
    conditionHook.handle(null, true);
    Assert.assertNull(new FixtureEntry().getState(null, null, null));
  }

  private static boolean rejectsCondition(LuaFunction function) {
    try {
      new DialogTextEntryHook(function, new Object[0], "NONE", "NONE", null, null, new SimpleBindings()).handleAsCondition(null);
      return false;
    } catch (org.luaj.vm2.LuaError expected) {
      return true;
    }
  }

  private static void coversExpectedFailurePaths() {
    Constructor<?> constructor = DialogTextEntryHookLua.class.getDeclaredConstructors()[0];
    DialogTextEntryHookLua first = new DialogTextEntryHookLua("shared_function", new Object[0]);
    DialogTextEntryHookLua second = new DialogTextEntryHookLua("shared_function", new Object[0]);
    first.setStartState("start");
    first.setEndState("end");
    first.getHookChilds().put(7, null);
    require(constructor.isVarArgs(), "descriptor remains JVM varargs");
    Assert.assertEquals(false, "wrong".equals(first.getHandleFunction()));
    Assert.assertEquals(false, Arrays.equals(new Object[] { Integer.valueOf(1) }, first.getArguments()));
    Assert.assertEquals(false, "wrong".equals(first.getStartState()));
    Assert.assertEquals(false, "wrong".equals(first.getEndState()));
    require(first.getHookChilds().containsKey(7), "existing reaction must remain present");
    Assert.assertEquals(false, second.getHookChilds().containsKey(7));
  }

  private static final class FixtureEntry extends DialogStateMachineFactoryEntry {
    @Override public State getState(AiEntityStateInterface ai, StateInterface state, javax.script.Bindings bindings) {
      return null;
    }
  }

  private static final class NoOpFunction extends LuaFunction {
    @Override public Varargs invoke(Varargs ignored) { return NONE; }
  }

  private static final class TrueFunction extends LuaFunction {
    @Override public Varargs invoke(Varargs ignored) { return TRUE; }
  }

  private static final class FalseFunction extends LuaFunction {
    @Override public Varargs invoke(Varargs ignored) { return FALSE; }
  }

  private static final class IntegerFunction extends LuaFunction {
    @Override public Varargs invoke(Varargs ignored) { return valueOf(1); }
  }

  private static void verifiesArgumentAcceptance(LuaFunction function, Object[] values, boolean accepted) {
    boolean constructed = false;
    try {
      new DialogTextEntryHook(function, values, "NONE", "NONE", null, null, new SimpleBindings());
      constructed = true;
    } catch (IllegalArgumentException expected) {
      constructed = false;
    } catch (NullPointerException expected) {
      constructed = false;
    }
    Assert.assertEquals(accepted, constructed);
  }

  private static void constructsSupportedArguments(LuaFunction function, Object[] values) {
    for (Object value : values) {
      new DialogTextEntryHook(function, new Object[] { value }, "NONE", "NONE", null, null, new SimpleBindings());
    }
  }

  private static void require(boolean condition, String message) {
    Assert.assertTrue(message, condition);
  }
}
