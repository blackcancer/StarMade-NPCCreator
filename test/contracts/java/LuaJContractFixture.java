import org.luaj.vm2.LuaError;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.Varargs;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.junit.Assert;

/** Pure LuaJ probe; deliberately independent from all StarMade state. */
public final class LuaJContractFixture {
  private LuaJContractFixture() { }

  public static void main(String[] args) {
    if (args.length == 0) {
      verifiesBooleanConditionContract();
      verifiesActionIntegerContract();
      verifiesCompilerCorpus();
      System.out.println("LUAJ_CONTRACT_ASSERTIONS_COMPLETE");
      System.out.println("LUAJ_CONTRACT_FIXTURE_COMPLETE");
      return;
    }
    if (args.length == 1 && "--expected-failure".equals(args[0])) {
      coversExpectedFailurePaths();
      System.out.println("LUAJ_CONTRACT_EXPECTED_FAILURE_ASSERTIONS_COMPLETE");
      System.out.println("LUAJ_CONTRACT_EXPECTED_FAILURE_COMPLETE");
      return;
    }
    throw new IllegalArgumentException("unsupported fixture mode");
  }

  private static void verifiesBooleanConditionContract() {
    Assert.assertEquals(Boolean.TRUE, Boolean.valueOf(result("return true").checkboolean(1)));
    Assert.assertEquals(Boolean.FALSE, Boolean.valueOf(result("return false").checkboolean(1)));
    for (String invalid : new String[] { "return 0", "return 'true'", "return nil" }) {
      verifiesLuaContract(invalid, true, true);
    }
    verifiesLuaContract("return true", true, false);
  }

  private static void verifiesActionIntegerContract() {
    Assert.assertEquals(-1, result("return -1").checkint(1));
    Assert.assertEquals(0, result("return 0").checkint(1));
    Assert.assertEquals(1, result("return 1").checkint(1));
    Assert.assertEquals(1, result("return 1.9").checkint(1));
    Assert.assertEquals(1, result("return '1'").checkint(1));
    for (String invalid : new String[] { "return true", "return 'action'", "return nil" }) {
      verifiesLuaContract(invalid, false, true);
    }
    verifiesLuaContract("return 1", false, false);
  }

  private static Varargs result(String source) {
    return JsePlatform.standardGlobals().load(source).invoke();
  }

  private static void verifiesCompilerCorpus() {
    Assert.assertEquals(0, compileAndInvoke(0));
    Assert.assertEquals(1, compileAndInvoke(1));
    int lastSuccess = findLastCompilingLocalCount();
    int firstFailure = lastSuccess + 1;
    Assert.assertEquals(lastSuccess, compileAndInvoke(lastSuccess));
    Assert.assertTrue("the first local-count above the measured boundary must fail", rejectsCompilerCorpus(firstFailure));
    System.out.println("LUAJ_COMPILER_LOCAL_LIMIT lastSuccess=" + lastSuccess + " firstFailure=" + firstFailure);
  }

  /** Finds the exact transition for this installed LuaJ profile by binary search. */
  private static int findLastCompilingLocalCount() {
    int low = 0;
    int high = 1;
    while (!rejectsCompilerCorpus(high)) {
      low = high;
      high *= 2;
    }
    while (low + 1 < high) {
      int middle = low + (high - low) / 2;
      if (rejectsCompilerCorpus(middle)) high = middle; else low = middle;
    }
    return low;
  }

  private static boolean rejectsCompilerCorpus(int statements) {
    try {
      compileAndInvoke(statements);
      return false;
    } catch (RuntimeException expected) {
      return true;
    }
  }

  private static int compileAndInvoke(int statements) {
    StringBuilder source = new StringBuilder();
    for (int index = 0; index < statements; index++) source.append("local v").append(index).append(" = ").append(index).append('\n');
    source.append("return ").append(statements);
    return JsePlatform.standardGlobals().load(source.toString()).invoke().checkint(1);
  }

  private static void verifiesLuaContract(String source, boolean condition, boolean shouldReject) {
    boolean rejected = false;
    try {
      if (condition) result(source).checkboolean(1); else result(source).checkint(1);
    } catch (LuaError expected) {
      rejected = true;
    }
    Assert.assertEquals("Lua contract rejection mismatch: " + source, shouldReject, rejected);
  }

  private static void coversExpectedFailurePaths() {
    Assert.assertEquals(Boolean.TRUE, Boolean.valueOf(result("return true").checkboolean(1)));
    Assert.assertEquals(Boolean.FALSE, Boolean.valueOf(result("return false").checkboolean(1)));
    Assert.assertEquals(-1, result("return -1").checkint(1));
    Assert.assertEquals(0, result("return 0").checkint(1));
    Assert.assertEquals(1, result("return 1").checkint(1));
    Assert.assertEquals(1, result("return 1.9").checkint(1));
    Assert.assertEquals(1, result("return '1'").checkint(1));
  }
}
