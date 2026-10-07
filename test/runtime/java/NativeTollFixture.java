import java.io.InputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import org.junit.Assert;
import org.schema.game.common.controller.SendableSegmentController;
import org.schema.game.common.controller.Ship;
import org.schema.game.common.controller.io.SegmentDataFileUtils;
import org.schema.game.common.controller.io.SegmentDataIONew;
import org.schema.game.common.data.element.ElementCollection;
import org.schema.game.common.data.element.ElementKeyMap;
import org.schema.game.common.data.player.dialog.AICreatureDialogAI;
import org.schema.game.common.data.world.RemoteSegment;
import org.schema.game.common.data.world.SegmentDataIntArray;
import org.schema.game.server.controller.ServerSegmentProvider;
import org.schema.game.server.data.GameServerState;
import org.schema.schine.ai.stateMachines.State;
import org.schema.schine.graphicsengine.core.Timer;
import org.schema.schine.resource.tag.Tag;

/**
 * Original API-only physical toll fixture. The generated adapter alone saves
 * player/target; the disk oracle never writes or copies segment bits. One door
 * cell and the installed consuming handler are exercised, not grouped-door
 * physics, the full Ship tick, server scheduling, sockets or creature spawn.
 * Reuses the owned cargo bootstrap; no proprietary source is embedded.
 */
public final class NativeTollFixture extends NativeCargoSaveFixture.CargoDialog {
  private static ExecutorService decoderExecutor;
  private final AICreatureDialogAI routing = NativeHookFixture.fixtureAiForProbe(false);

  public NativeTollFixture(String name, long credits) throws Exception { super(name, credits); }

  public static void main(String[] args) throws Exception {
    if (args.length != 2) throw new IllegalArgumentException("expected Lua path and synthetic entity directory");
    try {
      NativeCargoSaveFixture.main(args);
    } finally {
      // A failing Lua assertion may leave file HSQLDB open before its authored
      // SHUTDOWN. Close only this private JVM's databases while retaining failure.
      org.hsqldb.DatabaseManager.closeDatabases(org.hsqldb.Database.CLOSEMODE_NORMAL);
      // Do not initialize engine components from main just to close them: their
      // static workers would inherit main's non-daemon status on an early fault.
      // Release only the decoder actually opened by this private fixture worker.
      if (decoderExecutor != null) {
        decoderExecutor.shutdown();
        Assert.assertTrue("native decoder executor did not close", decoderExecutor.awaitTermination(10, TimeUnit.SECONDS));
      }
    }
    System.out.println("NATIVE_TOLL_FIXTURE_COMPLETE");
  }

  @Override public State getStateCurrent() { return routing.getStateCurrent(); }
  @Override public int setConversationState(String value) { return routing.setConversationState(value); }

  /** Check the native player save independently of the later structure save. */
  @Override public void assertSaved(long credits, int quantity) throws Exception {
    Assert.assertEquals(0, quantity);
    NativePlayerSaveFixture.assertSaved((GameServerState) owner.getState(),
      Paths.get(GameServerState.ENTITY_DATABASE_PATH), getEntity().getName(), credits, 0);
    Assert.assertEquals(0, getEntity().getPersonalInventory().getOverallQuantity((short) 424));
    Assert.assertEquals(0, cargo.getOverallQuantity((short) 424));
  }

  /** Place one actual installed door cell on a retained player-built structure. */
  public void addGate() throws Exception {
    Assert.assertTrue(ElementKeyMap.getInfo((short) 122).canActivate());
    RemoteSegment segment = new RemoteSegment(owner);
    segment.setPos(0, 0, 0);
    SegmentDataIntArray data = new SegmentDataIntArray(false);
    data.assignData(segment);
    data.setInfoElementForcedAddUnsynched((byte) 1, (byte) 2, (byte) 3, (short) 122, (byte) 0, (byte) 0, false);
    data.revalidateData(owner.getState().getUpdateTime(), false);
    Assert.assertEquals(1, data.getSize());
    Assert.assertTrue(data.isBBValid());
    owner.getSegmentBuffer().addImmediate(segment);
    owner.setTouched(true, false);
    Assert.assertTrue(owner.isTouched());
    Assert.assertNotNull(owner.getSegmentBuffer().getPointUnsave(1, 2, 3));
    Assert.assertEquals(122, owner.getSegmentBuffer().getPointUnsave(1, 2, 3).getType());
    Assert.assertFalse(owner.getSegmentBuffer().getPointUnsave(1, 2, 3).isActive());
  }

  /** Consume the exact requested native activation, without setting active bits. */
  public void consumeGate(boolean desired) throws Exception {
    Assert.assertEquals(1, owner.getBlockActivationBuffer().size());
    Assert.assertEquals(ElementCollection.getEncodeActivation(
      owner.getSegmentBuffer().getPointUnsave(1, 2, 3), true, desired, false), owner.getBlockActivationBuffer().firstLong());
    Timer timer = new Timer();
    timer.initialize(true);
    timer.updateFPS(true);
    assertPositiveClock(timer.currentTime);
    NativePlayerSaveFixture.field(GameServerState.class, owner.getState(), "udpateTime", timer.currentTime);
    Method consume = SendableSegmentController.class.getDeclaredMethod("handleActivationsServer", Timer.class);
    consume.setAccessible(true);
    consume.invoke(owner, timer);
    Assert.assertEquals(0, owner.getBlockActivationBuffer().size());
    Assert.assertEquals(desired, owner.getSegmentBuffer().getPointUnsave(1, 2, 3).isActive());
  }

  /** Refuse an uninitialized synthetic tick rather than testing an invalid save timestamp. */
  public static void assertPositiveClock(long time) {
    Assert.assertTrue("native activation clock must be positive", time > 0);
  }

  /** Reopen generated saves into a new owner and new disk-filled data container. */
  public void assertGateSaved(boolean desired) throws Exception {
    Path entityRoot = Paths.get(GameServerState.ENTITY_DATABASE_PATH).toAbsolutePath().normalize();
    SegmentDataIONew io = (SegmentDataIONew) owner.getSegmentProvider().getSegmentDataIO();
    Assert.assertTrue(Paths.get(io.getSegmentDataPath(false)).toAbsolutePath().normalize().startsWith(entityRoot));
    Assert.assertTrue("generated adapter did not save target tag", Files.isRegularFile(entityRoot.resolve(owner.getUniqueIdentifier() + ".ent")));
    Field retrieverField = Class.forName("org.schema.game.client.controller.element.world.ClientSegmentProvider")
      .getDeclaredField("localSegmentRetriever");
    retrieverField.setAccessible(true);
    Object retriever = retrieverField.get(null);
    Field executorField = retriever.getClass().getDeclaredField("executor");
    executorField.setAccessible(true);
    decoderExecutor = (ExecutorService) executorField.get(retriever);
    owner.getSegmentProvider().releaseFileHandles();
    Ship loaded = new Ship(owner.getState());
    loaded.initialize();
    loaded.getWorldTransform().setIdentity();
    loaded.newNetworkObject();
    loaded.getNetworkObject().init();
    loaded.getNetworkObject().addObserversForFields();
    try (InputStream input = Files.newInputStream(entityRoot.resolve(owner.getUniqueIdentifier() + ".ent"))) {
      loaded.fromTagStructure(Tag.readFrom(input, true, false));
    }
    Assert.assertEquals(owner.getUniqueIdentifier(), loaded.getUniqueIdentifier());
    Assert.assertEquals(0, loaded.getSegmentBuffer().getTotalNonEmptySize());
    RemoteSegment restored = new RemoteSegment(loaded);
    restored.setPos(0, 0, 0);
    new SegmentDataIntArray(false).assignData(restored);
    Assert.assertEquals(SegmentDataFileUtils.READ_DATA,
      ((ServerSegmentProvider) loaded.getSegmentProvider()).requestSegmentFromDatabase(restored));
    restored.getSegmentData().revalidateData(owner.getState().getUpdateTime(), false);
    Assert.assertEquals(1, restored.getSegmentData().getSize());
    loaded.getSegmentBuffer().addImmediate(restored);
    Assert.assertEquals(122, loaded.getSegmentBuffer().getPointUnsave(1, 2, 3).getType());
    Assert.assertEquals("saved gate state", desired, loaded.getSegmentBuffer().getPointUnsave(1, 2, 3).isActive());
    loaded.getSegmentProvider().releaseFileHandles();
  }
}
