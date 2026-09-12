/** Regression controls for exact completion-record validation. */
public final class EarlyZeroExitFixture {
  private EarlyZeroExitFixture() { }

  public static void main(String[] args) {
    if (args.length == 0) {
      System.out.println("ENGINE_CONTRACT_ASSERTIONS_COMPLETE");
      return;
    }
    if (args.length != 1) throw new IllegalArgumentException("unsupported fixture mode");
    if ("--substring".equals(args[0])) {
      System.out.println("ENGINE_CONTRACT_ASSERTIONS_COMPLETE");
      System.out.println("diagnostic ENGINE_CONTRACT_FIXTURE_COMPLETE but execution stopped early");
      return;
    }
    if ("--prefix".equals(args[0])) {
      System.out.println("ENGINE_CONTRACT_ASSERTIONS_COMPLETE");
      System.out.println("ENGINE_CONTRACT_FIXTURE_COMPLETE extra-data");
      return;
    }
    if ("--nonzero".equals(args[0])) {
      System.out.println("ENGINE_CONTRACT_ASSERTIONS_COMPLETE");
      System.out.println("ENGINE_CONTRACT_FIXTURE_COMPLETE");
      throw new IllegalStateException("expected nonzero completion record");
    }
    if ("--valid".equals(args[0])) {
      System.out.println("ENGINE_CONTRACT_ASSERTIONS_COMPLETE");
      System.out.println("ENGINE_CONTRACT_FIXTURE_COMPLETE");
      return;
    }
    throw new IllegalArgumentException("unsupported fixture mode");
  }
}
