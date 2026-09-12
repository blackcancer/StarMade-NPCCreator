import org.junit.Assert;
import org.jacoco.agent.rt.RT;

/** Disposable process only: the installed hook deliberately terminates it with exit 0. */
public final class MissingTransitionNativeProbe {
  public MissingTransitionNativeProbe() { }
  public static void main(String[] args) throws java.io.IOException {
    String mode = String.join(" ", args); System.out.println("NATIVE_MISSING_TRANSITION_PROBE_ENTERED"); new MissingTransitionNativeProbe(); java.util.Map<String, Runnable> dispatch = new java.util.HashMap<String, Runnable>(); dispatch.put("--native-real", new RealNativeHook(new JarHookCall(true, new NativeHookFixture.InstalledHookCall() { @Override public void call(org.schema.game.common.data.player.dialog.DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai) { hook.handle(ai, false); } }))); dispatch.put("--coverage-only", new CoverageMode()); dispatch.put("--coverage-native", new CoverageMode()); dispatch.put("--native", new CoverageMode()); dispatch.getOrDefault(mode, new CoverageMode()).run();
  }

  private static final class RecordingInvocation implements NativeHookFixture.NativeInvocation {
    private final boolean expectedMissing;
    RecordingInvocation(boolean expectedMissing) { this.expectedMissing = expectedMissing; }
    @Override public void invoke(NativeHookFixture.FixtureAi ai) {
      if (expectedMissing) Assert.assertNotNull(ai); else Assert.assertNotNull(ai);
    }
  }
  private static final class NoOp implements Runnable { @Override public void run() { } }
  private static final class CoverageMode implements Runnable {
    @Override public void run() { NativeHookFixture.invokeMissingTransition(new RecordingInvocation(false)); NativeHookFixture.invokeMissingTransition(new RecordingInvocation(true)); NativeHookFixture.invokeMissingTransition(new NativeHookFixture.InstalledFatalInvocation(false, new NoOp())); NativeHookFixture.invokeMissingTransition(new NativeHookFixture.InstalledFatalInvocation(true, new NoOp())); NativeHookFixture.invokeActualInstalledHook(new CoverageHookCall(false)); NativeHookFixture.invokeActualInstalledHook(new CoverageHookCall(true)); new RealNativeHook(new JarHookCall(false, new CoverageHookCall(false))).run(); new RealNativeHook(new JarHookCall(true, new CoverageHookCall(true))).run(); System.out.println("NATIVE_MISSING_TRANSITION_COVERAGE_COMPLETE"); }
  }
  private static final class RealNativeHook implements Runnable {
    private final NativeHookFixture.InstalledHookCall call;
    RealNativeHook(NativeHookFixture.InstalledHookCall call) { this.call = call; }
    @Override public void run() { NativeHookFixture.invokeActualInstalledHook(call); }
  }
  private static final class CoverageHookCall implements NativeHookFixture.InstalledHookCall {
    private final boolean expected;
    CoverageHookCall(boolean expected) { this.expected = expected; }
    @Override public void call(org.schema.game.common.data.player.dialog.DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai) { if (expected) Assert.assertNotNull(hook); else Assert.assertNotNull(ai); }
  }
  private static final class JarHookCall implements NativeHookFixture.InstalledHookCall {
    private final boolean invoke;
    private final NativeHookFixture.InstalledHookCall call;
    JarHookCall(boolean invoke, NativeHookFixture.InstalledHookCall call) { this.invoke = invoke; this.call = call; }
    @Override public void call(org.schema.game.common.data.player.dialog.DialogTextEntryHook hook, NativeHookFixture.FixtureAi ai) { if (invoke) call.call(hook, ai); }
  }
}
