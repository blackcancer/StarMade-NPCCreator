import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import javax.script.SimpleBindings;
import org.junit.Assert;
import org.luaj.vm2.LuaFunction;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.Varargs;
import org.schema.game.common.data.player.dialog.AICreatureDialogAI;
import org.schema.game.common.data.player.PlayerState;
import org.schema.game.common.data.player.dialog.DialogCancelState;
import org.schema.game.common.data.player.dialog.DialogStateMachineFactory;
import org.schema.game.common.data.player.dialog.DialogTextEntryHook;
import org.schema.game.common.data.player.dialog.TextEntry;
import org.schema.schine.ai.AiEntityStateInterface;
import org.schema.schine.ai.stateMachines.FSMException;
import org.schema.schine.ai.stateMachines.State;
import org.schema.schine.ai.stateMachines.Transition;

/**
 * Calls the installed DialogTextEntryHook directly.  FixtureAi and FixtureState are
 * deliberately tiny faithful doubles: no server, player, entity, database or world
 * is allocated.  Unsafe allocation skips AICreatureDialogAI's production constructor,
 * which dereferences a PlayerState, but does not replace any method under test.
 */
public final class NativeHookFixture {
  private NativeHookFixture() { }

  public static void main(String[] args) {
    if (args.length == 0) {
      verifiesActionTransitionAndReturnContracts();
      verifiesCancelAndBasicDialogueConstruction();
      System.out.println("NATIVE_HOOK_ASSERTIONS_COMPLETE");
      System.out.println("NATIVE_HOOK_FIXTURE_COMPLETE");
      return;
    }
    throw new IllegalArgumentException("unsupported fixture mode");
  }

  private static void verifiesActionTransitionAndReturnContracts() {
    FixtureAi ai = fixtureAi(new RecordingState(false));
    DialogTextEntryHook hook = hook(new IntegerFunction(7), "start", "end");
    hook.handle(ai, false);
    Assert.assertEquals(list("start", "end"), ai.conversationStates);
    Assert.assertEquals(Transition.DIALOG_HOOK, ai.state.transition);
    Assert.assertEquals(7, ai.state.subId);

    FixtureAi followUpAi = fixtureAi(new RecordingState(false));
    hook(new IntegerFunction(3), "before", "after").handle(followUpAi, true);
    Assert.assertEquals(list("before", "after"), followUpAi.conversationStates);
    Assert.assertNull(followUpAi.state.transition);

    FixtureAi wrongTypeAi = fixtureAi(new RecordingState(false));
    hook(new BooleanFunction(), "bad-start", "bad-end").handle(wrongTypeAi, false);
    Assert.assertEquals(list("bad-start"), wrongTypeAi.conversationStates);
    Assert.assertNull(wrongTypeAi.state.transition);
  }

  private static void verifiesCancelAndBasicDialogueConstruction() {
    FixtureAi cancelAi = fixtureAi(new RecordingState(false));
    cancelAi.currentState = allocate(DialogCancelState.class);
    hook(new IntegerFunction(4), "cancel-start", "cancel-end").handle(cancelAi, false);
    Assert.assertEquals(list("cancel-start", "cancel-end"), cancelAi.conversationStates);
    Assert.assertNull(cancelAi.state.transition);

    TextEntry root = new TextEntry("fixture root", 1L);
    DialogStateMachineFactory factory = new DialogStateMachineFactory(cancelAi, new RecordingState(false),
        new RecordingState(false), new RecordingState(false), new RecordingState(false), null, new SimpleBindings());
    factory.setRootEntry(root);
    Assert.assertSame(root, factory.getRootEntry());
    Assert.assertNotNull(root.getState(cancelAi, null, new SimpleBindings()));
    RecordingState lifecycle = new RecordingState(false);
    Assert.assertTrue(lifecycle.onEnter());
    Assert.assertTrue(lifecycle.onExit());
    Assert.assertTrue(lifecycle.onUpdate());
    verifiesUnsafeLookupBranches();
  }

  static void invokeMissingTransition(NativeInvocation invocation) {
    invocation.invoke(fixtureAi(new RecordingState(true)));
  }

  static void invokeActualInstalledHook(InstalledHookCall call) {
    FixtureAi ai = fixtureAi(new RecordingState(true)); call.call(hook(new IntegerFunction(9), "missing-start", "missing-end"), ai);
  }

  interface NativeInvocation {
    void invoke(FixtureAi ai);
  }

  interface InstalledHookCall {
    void call(DialogTextEntryHook hook, FixtureAi ai);
  }

  static final class InstalledFatalInvocation implements NativeInvocation {
    private final boolean invoke;
    private final Runnable action;
    InstalledFatalInvocation(boolean invoke, Runnable action) { this.invoke = invoke; this.action = action; }
    @Override public void invoke(FixtureAi ai) { if (invoke) action.run(); }
  }

  private static void verifiesUnsafeLookupBranches() {
    Assert.assertNotNull("fixture allocator must locate Unsafe", unsafeForField("theUnsafe"));
    Assert.assertNull("unknown Unsafe field must return no allocator", unsafeForField("notARealUnsafeField"));
    Assert.assertNull("void cannot be allocated", rawAllocate(Void.TYPE));
  }

  private static DialogTextEntryHook hook(LuaFunction function, String start, String end) {
    return new DialogTextEntryHook(function, new Object[0], start, end, null, null, new SimpleBindings());
  }

  private static FixtureAi fixtureAi(RecordingState state) {
    FixtureAi ai = new FixtureAi();
    ai.conversationStates = new ArrayList<String>();
    ai.state = state;
    ai.currentState = state;
    return ai;
  }

  private static List<String> list(String... entries) {
    List<String> values = new ArrayList<String>();
    for (String entry : entries) values.add(entry);
    return values;
  }

  static final class FixtureAi extends AICreatureDialogAI {
    List<String> conversationStates;
    RecordingState state;
    State currentState;
    private FixtureAi() { super("isolated-fixture", allocate(PlayerState.class), null); }
    @Override public int setConversationState(String value) { conversationStates.add(value); return 0; }
    @Override public State getStateCurrent() { return currentState; }
  }

  private static final class RecordingState extends State {
    Transition transition;
    int subId;
    final boolean missing;
    RecordingState(boolean missing) { super(null); this.missing = missing; }
    @Override public void stateTransition(Transition value, int id) throws FSMException {
      if (missing) throw new FSMException("L01_NATIVE_MISSING_TRANSITION_THROWN");
      transition = value;
      subId = id;
    }
    @Override public boolean onEnter() { return true; }
    @Override public boolean onExit() { return true; }
    @Override public boolean onUpdate() { return true; }
  }

  private static final class IntegerFunction extends LuaFunction {
    private final int result;
    IntegerFunction(int result) { this.result = result; }
    @Override public Varargs invoke(Varargs ignored) { return LuaValue.valueOf(result); }
  }

  private static final class BooleanFunction extends LuaFunction {
    @Override public Varargs invoke(Varargs ignored) { return LuaValue.TRUE; }
  }

  @SuppressWarnings("unchecked")
  private static <T> T allocate(Class<T> type) {
    return (T) java.util.Objects.requireNonNull(rawAllocate(type), "fixture allocation unavailable");
  }

  @SuppressWarnings("unchecked")
  private static Object rawAllocate(Class<?> type) {
    try {
      return java.util.Objects.requireNonNull(unsafeForField("theUnsafe"), "fixture allocator unavailable").allocateInstance(type);
    } catch (InstantiationException exception) {
      return null;
    }
  }

  private static sun.misc.Unsafe unsafeForField(String fieldName) {
    try {
      Field field = sun.misc.Unsafe.class.getDeclaredField(fieldName);
      field.setAccessible(true);
      return (sun.misc.Unsafe) field.get(null);
    } catch (ReflectiveOperationException exception) {
      return null;
    }
  }
}
