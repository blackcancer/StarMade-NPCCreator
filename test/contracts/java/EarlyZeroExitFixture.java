/** Regression control: a clean exit without its marker must never be accepted. */
public final class EarlyZeroExitFixture {
  private EarlyZeroExitFixture() { }

  public static void main(String[] args) {
    // Intentionally return 0 without the completion marker.
  }
}
