import org.luaj.vm2.LuaValue;
import org.luaj.vm2.Varargs;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.junit.Assert;

/** Reports and asserts the actual class origins of the submitted class path. */
public final class ClassOriginFixture {
  private ClassOriginFixture() { }

  public static void main(String[] args) {
    if (args.length == 0) {
      requireOrigin(Varargs.class, "luaj-jme-3.0.jar");
      requireOrigin(LuaValue.class, "luaj-jme-3.0.jar");
      requireOrigin(org.luaj.vm2.compiler.LuaC.class, "luaj-jme-3.0.jar");
      requireOrigin(JsePlatform.class, "luaj-jse-3.0.jar");
      System.out.println("CLASS_ORIGIN_ASSERTIONS_COMPLETE");
      System.out.println("CLASS_ORIGIN_FIXTURE_COMPLETE");
      return;
    }
    throw new IllegalArgumentException("unsupported fixture mode");
  }

  private static void requireOrigin(Class<?> type, String expectedJar) {
    String origin = type.getProtectionDomain().getCodeSource().getLocation().toString();
    System.out.println(type.getName() + " source: " + origin);
    Assert.assertTrue(type.getName() + " expected " + expectedJar, origin.endsWith(expectedJar));
  }
}
