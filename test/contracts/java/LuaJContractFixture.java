import org.luaj.vm2.LuaError;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.Varargs;
import org.luaj.vm2.lib.jse.JsePlatform;

/** Pure LuaJ probe; deliberately independent from all StarMade state. */
public final class LuaJContractFixture {
  private LuaJContractFixture() { }

  public static void main(String[] args) {
    verifiesBooleanConditionContract();
    verifiesActionIntegerContract();
    System.out.println("LUAJ_CONTRACT_FIXTURE_COMPLETE");
  }

  private static void verifiesBooleanConditionContract() {
    require(result("return true").checkboolean(1), "true must be a valid condition");
    require(!result("return false").checkboolean(1), "false must be a valid condition");
    for (String invalid : new String[] { "return 0", "return 'true'", "return nil" }) {
      expectLuaError(invalid, true);
    }
  }

  private static void verifiesActionIntegerContract() {
    require(result("return -1").checkint(1) == -1, "negative action codes are representable");
    require(result("return 0").checkint(1) == 0, "zero action code is representable");
    require(result("return 1").checkint(1) == 1, "positive action code is representable");
    require(result("return 1.9").checkint(1) == 1, "LuaJ checkint truncates fractional numbers");
    require(result("return '1'").checkint(1) == 1, "installed LuaJ accepts numeric strings for checkint");
    for (String invalid : new String[] { "return true", "return 'action'", "return nil" }) {
      expectLuaError(invalid, false);
    }
  }

  private static Varargs result(String source) {
    return JsePlatform.standardGlobals().load(source).invoke();
  }

  private static void expectLuaError(String source, boolean condition) {
    try {
      if (condition) result(source).checkboolean(1); else result(source).checkint(1);
      throw new AssertionError("invalid Lua result must fail its contract: " + source);
    } catch (LuaError expected) { }
  }

  private static void require(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }
}
