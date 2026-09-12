import javax.script.SimpleBindings;
import org.junit.Assert;
import org.luaj.vm2.LuaFunction;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.Varargs;
import org.schema.game.common.data.player.dialog.DialogTextEntryHook;

/**
 * Disposable process probe for the installed missing-transition exit behaviour.
 * No server, world, player, entity, or installed data is allocated or modified.
 */
public final class MissingTransitionNativeProbe {
  private MissingTransitionNativeProbe() { }

  public static void main(String[] args) {
    if (args.length != 1) throw new IllegalArgumentException("unsupported fixture mode");
    if (args[0].startsWith("--native-real")) {
      invokeNativeFatal("--native-real".equals(args[0])
          ? new JarHookCall(new InstalledHandleOperation(), true)
          : new JarHookCall(new FatalControlOperation(), true));
      return;
    }
    if ("--control-return".equals(args[0])) {
      invokeAndPrintPostCallSentinel(false);
      return;
    }
    if ("--missing-control-return".equals(args[0])) {
      verifiesMissingBranchControl();
      return;
    }
    throw new IllegalArgumentException("unsupported fixture mode");
  }

  /** The line after handle is the oracle: native System.exit(0) prevents it. */
  private static void invokeAndPrintPostCallSentinel(boolean missingTransition) {
    System.out.println("NATIVE_MISSING_TRANSITION_PROBE_ENTERED");
    NativeHookFixture.invokeActualInstalledHook(new JarHookCall(new InstalledHandleOperation(), missingTransition));
    System.out.println("NATIVE_MISSING_TRANSITION_POST_HANDLE_SENTINEL");
  }

  /**
   * The statement immediately after the installed call is the fatal-path oracle.
   * The real installed hook catches FSMException and terminates this subprocess with
   * status zero; if that behaviour ever changes to a normal return, this marker is
   * emitted by the very same caller that made the installed call.
   */
  private static void invokeNativeFatal(NativeHookFixture.InstalledHookCall call) {
    System.out.println("NATIVE_MISSING_TRANSITION_PROBE_ENTERED");
    NativeHookFixture.invokeActualInstalledHook(call);
    System.out.println("NATIVE_MISSING_TRANSITION_FATAL_CONTROL_RETURNED");
  }

  /** A labelled double exercises the same caller's missing branch without System.exit. */
  private static void verifiesMissingBranchControl() {
    System.out.println("NATIVE_MISSING_TRANSITION_PROBE_ENTERED");
    NoOpFunction function = new NoOpFunction();
    Assert.assertEquals(0, function.invoke(LuaValue.NONE).narg());
    NonFatalMissingControlHook hook = new NonFatalMissingControlHook(function);
    NativeHookFixture.invokeInstalledHook(hook, NativeHookFixture.fixtureAiForProbe(true), new JarHookCall(new RecordingHandleOperation(), true));
    Assert.assertTrue("the labelled missing-branch control must be invoked", hook.called);
    System.out.println("NATIVE_MISSING_TRANSITION_POST_HANDLE_SENTINEL");
  }

  private interface HandleOperation {
    void handle(DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai, boolean followUp);
  }

  /** Adapter boundary: the installed operation is supplied only to the real probe. */
  private static final class JarHookCall implements NativeHookFixture.InstalledHookCall {
    private final HandleOperation operation;
    private final boolean missingTransition;

    JarHookCall(HandleOperation operation, boolean missingTransition) { this.operation = operation; this.missingTransition = missingTransition; }

    @Override
    public void call(DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai) {
      if (missingTransition) {
        operation.handle(hook, ai, false);
      } else {
        operation.handle(hook, NativeHookFixture.fixtureAiForProbe(false), false);
      }
    }
  }

  private static final class InstalledHandleOperation implements HandleOperation {
    @Override public void handle(DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai, boolean followUp) { hook.handle(ai, followUp); }
  }

  private static final class RecordingHandleOperation implements HandleOperation {
    @Override public void handle(DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai, boolean followUp) {
      hook.handle(ai, followUp);
      Assert.assertTrue("the controlled hook must be reached through JarHookCall", ((NonFatalMissingControlHook) hook).called);
    }
  }

  /** Explicit control for the fatal caller: validates its exact hook/AI arguments. */
  private static final class FatalControlOperation implements HandleOperation {
    @Override public void handle(DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai, boolean followUp) {
      Assert.assertNotNull("fatal caller must supply the installed hook", hook);
      Assert.assertNotNull("fatal caller must supply the isolated AI double", ai);
      Assert.assertFalse("fatal caller must not mark the transition as follow-up", followUp);
    }
  }

  private static final class NonFatalMissingControlHook extends DialogTextEntryHook {
    boolean called;
    NonFatalMissingControlHook(LuaFunction function) { super(function, new Object[0], "missing-start", "missing-end", null, null, new SimpleBindings()); }
    @Override public void handle(org.schema.schine.ai.AiEntityStateInterface ai, boolean followUp) { called = true; }
  }

  private static final class NoOpFunction extends LuaFunction {
    @Override public Varargs invoke(Varargs ignored) { return LuaValue.NONE; }
  }
}
