import java.lang.reflect.Field;
import java.lang.management.ManagementFactory;
import java.lang.management.ThreadInfo;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.util.Arrays;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap;
import org.junit.Assert;
import org.luaj.vm2.Globals;
import org.luaj.vm2.lib.jse.CoerceJavaToLua;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.schema.game.common.controller.database.DatabaseIndex;
import org.schema.game.common.controller.database.tables.TableManager;
import org.schema.game.common.data.SendableGameState;
import org.schema.game.common.data.element.ElementCategory;
import org.schema.game.common.data.element.ElementInformation;
import org.schema.game.common.data.element.ElementKeyMap;
import org.schema.game.common.data.player.PlayerState;
import org.schema.game.common.data.player.faction.FactionManager;
import org.schema.game.server.controller.GameServerController;
import org.schema.game.server.data.GameServerState;
import org.schema.schine.resource.tag.Tag;
import org.schema.schine.resource.DiskWritable;

/**
 * Original API-only player-save fixture. Real PlayerState serialization, native
 * entity writing/reading and HSQL metadata run in a disposable directory. Unsafe
 * skips server/controller startup; no running world, account or copied engine
 * implementation is used. This is not a live server or save/SQL atomicity proof.
 */
public final class NativePlayerSaveFixture {
  public static void main(String[] args) throws Exception {
    Assert.assertEquals("expected synthetic directory, write/read mode and fault", 3, args.length);
    Assert.assertTrue(Arrays.asList("none", "SaveAlice", "SaveBob", "write-error", "lock", "lock-bypass", "lock-stale", "lock-timeout").contains(args[2]));
    new NativePlayerSaveFixture().verify(Paths.get(args[0]), args[1], args[2]);
    System.out.println("NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE");
  }

  private void verify(Path directory, String mode, String fault) throws Exception {
    Assert.assertTrue(directory.toAbsolutePath().startsWith(Paths.get(System.getProperty("java.io.tmpdir"))));
    if (mode.equals("write")) Files.createDirectories(directory.resolve("tmp"));
    GameServerState.ENTITY_DATABASE_PATH = directory.toString();
    ElementCategory category = new ElementCategory("save fixture", null);
    ElementInformation ore = new ElementInformation((short) 424, "save fixture ore", category, new short[6]);
    ore.volume = 1.0f;
    ElementKeyMap.initElements(Collections.singletonList(ore), category);
    Class.forName("org.hsqldb.jdbc.JDBCDriver");
    try (Connection connection = DriverManager.getConnection("jdbc:hsqldb:mem:native_player_save", "SA", "")) {
      GameServerState state = createState(connection);
      TableManager tables = state.getDatabaseIndex().getTableManager();
      if (mode.equals("replacement-read")) {
        verifyReplacementReader(state, directory);
      } else {
      if (fault.startsWith("lock")) verifyWriterLock(state, directory, fault);
      if (mode.equals("write")) {
        PlayerState alice = player(state, "SaveAlice", 100, 0);
        PlayerState bob = player(state, "SaveBob", 70, 2);
        save(alice);
        save(bob);
        assertSaved(state, directory, "SaveAlice", 100, 0);
        assertSaved(state, directory, "SaveBob", 70, 2);
        alice.getPersonalInventory().incExistingOrNextFreeSlot((short) 424, 1);
        alice.setCredits(80);
        // Unsaved memory changes must not alter the existing checkpoint.
        assertSaved(state, directory, "SaveAlice", 100, 0);
        if (fault.equals("write-error")) {
          // Obstruct only this disposable writer's temp directory. The native
          // write must throw and leave the prior player checkpoint readable.
          Files.delete(directory.resolve("tmp"));
          Files.createFile(directory.resolve("tmp"));
        }
        save(alice);
        if (Arrays.asList("SaveAlice", "SaveBob").contains(fault)) {
          // Negative oracle: a native file save is not proof of metadata rows.
          try (PreparedStatement deleted = connection.prepareStatement("DELETE FROM PLAYERS WHERE NAME=?")) {
            deleted.setString(1, fault.toLowerCase(Locale.ROOT));
            Assert.assertEquals(1, deleted.executeUpdate());
          }
        }
        Assert.assertTrue("native metadata missing: SaveAlice", tables.getPlayerTable().getPlayerId("SaveAlice") >= 0);
        Assert.assertTrue("native metadata missing: SaveBob", tables.getPlayerTable().getPlayerId("SaveBob") >= 0);
      } else {
        Assert.assertEquals("read", mode);
        // This fresh JVM has no player-metadata rows: only entity files survive.
        Assert.assertEquals(-1, tables.getPlayerTable().getPlayerId("SaveAlice"));
        Assert.assertEquals(-1, tables.getPlayerTable().getPlayerId("SaveBob"));
      }
      if (fault.equals("write-error")) assertSaved(state, directory, "SaveAlice", 100, 0);
      else assertSaved(state, directory, "SaveAlice", 80, 1);
      assertSaved(state, directory, "SaveBob", 70, 2);
      Assert.assertFalse(Files.exists(directory.resolve("ENTITY_PLAYERSTATE_SaveAlice.ent.old")));
      Assert.assertFalse(Files.exists(directory.resolve("tmp/ENTITY_PLAYERSTATE_SaveAlice.ent.tmp")));
      }
    }
  }

  /** Diagnose missing-primary replacement failure without choosing a partial copy. */
  private void verifyReplacementReader(GameServerState state, Path directory) throws Exception {
    GameServerState.ENTITY_DATABASE_PATH = directory + "/";
    Exception failure = null;
    try { state.getController().readEntity("ENTITY_PLAYERSTATE_SaveAlice"); }
    catch (Exception expected) { failure = expected; }
    Assert.assertNotNull("native reader unexpectedly accepted primary", failure);
    Assert.assertEquals("EntityNotFountException", failure.getClass().getSimpleName());
    Assert.assertFalse(Files.exists(directory.resolve("ENTITY_PLAYERSTATE_SaveAlice.ent")));
    String[] copies = {"ENTITY_PLAYERSTATE_SaveAlice.ent.old", "tmp/ENTITY_PLAYERSTATE_SaveAlice.ent.tmp"};
    long[] credits = {100, 80};
    for (int i = 0; i < copies.length; i++) {
      PlayerState loaded = player(state, "SaveAlice", 0, 0);
      try (var stream = Files.newInputStream(directory.resolve(copies[i]))) {
        loaded.fromTagStructure(Tag.readFrom(stream, true, false));
      }
      Assert.assertEquals(credits[i], loaded.getCredits());
      Assert.assertEquals(i, loaded.getPersonalInventory().getOverallQuantity((short) 424));
    }
    assertSaved(state, directory, "SaveBob", 70, 2);
    Assert.assertFalse(Files.exists(directory.resolve("ENTITY_PLAYERSTATE_SaveAlice.ent")));
  }

  /** Prove native serialization takes its snapshot after acquiring the file lock. */
  private void verifyWriterLock(GameServerState state, Path directory, String fault) throws Exception {
    PlayerState live = player(state, "LockProbe", 100, 0);
    PlayerState target = fault.equals("lock-stale") ? player(state, "LockProbe", 100, 0) : live;
    save(live);
    assertWriterLock(state, directory, target, fault,
      () -> assertSaved(state, directory, "LockProbe", 100, 0),
      () -> { live.setCredits(80); live.getPersonalInventory().incExistingOrNextFreeSlot((short) 424, 2); },
      () -> assertSaved(state, directory, "LockProbe", 80, 2));
  }

  @FunctionalInterface public interface CheckedAction { void run() throws Exception; }

  /** Shared player/cargo regression; target serialization and file IO remain native. */
  public static void assertWriterLock(GameServerState state, Path directory, DiskWritable target, String fault,
      CheckedAction before, CheckedAction mutate, CheckedAction after) throws Exception {
    String file = target.getUniqueIdentifier() + ".ent";
    Object lock;
    synchronized (GameServerState.fileLocks) { lock = GameServerState.fileLocks.get(file); }
    Assert.assertNotNull("native writer did not install a file lock", lock);
    CountDownLatch start = new CountDownLatch(1);
    FutureTask<Void> write = new FutureTask<>(() -> {
      start.await();
      state.getController().writeEntity(target, true);
      return null;
    });
    Thread worker = new Thread(write, "native-writer-lock-regression");
    worker.setDaemon(true);
    synchronized (lock) {
      if (fault.equals("lock-bypass")) {
        synchronized (GameServerState.fileLocks) { GameServerState.fileLocks.remove(file); }
      }
      worker.start();
      long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
      if (fault.equals("lock-timeout")) deadline = 0;
      // The latch guarantees at least one observation before the write begins.
      while (worker.getState() != Thread.State.BLOCKED) {
        start.countDown();
        Assert.assertFalse("writer bypassed file lock", write.isDone());
        Assert.assertTrue("writer lock observation timed out", System.nanoTime() < deadline);
        Thread.yield();
      }
      ThreadInfo info = ManagementFactory.getThreadMXBean().getThreadInfo(worker.getId());
      Assert.assertEquals(Thread.currentThread().getId(), info.getLockOwnerId());
      Assert.assertEquals(System.identityHashCode(lock), info.getLockInfo().getIdentityHashCode());
      before.run();
      mutate.run();
    }
    write.get(20, TimeUnit.SECONDS);
    after.run();
    Assert.assertFalse(Files.exists(directory.resolve(file + ".old")));
    Assert.assertFalse(Files.exists(directory.resolve("tmp/" + file + ".tmp")));
  }

  /** Shared startup boundary; all player serialization and engine writes stay native. */
  public static GameServerState createState(Connection connection) throws Exception {
    TableManager tables = new TableManager(connection);
    tables.getPlayerTable().createTable();
    DatabaseIndex index = allocate(DatabaseIndex.class);
    field(DatabaseIndex.class, index, "tableManager", tables);
    GameServerState state = allocate(GameServerState.class);
    field(GameServerState.class, state, "databaseIndex", index);
    SendableGameState game = allocate(SendableGameState.class);
    field(SendableGameState.class, game, "state", state);
    FactionManager factions = allocate(FactionManager.class);
    field(FactionManager.class, factions, "factionMap", new Int2ObjectOpenHashMap<>());
    field(SendableGameState.class, game, "factionManager", factions);
    state.setGameState(game);
    GameServerController controller = allocate(GameServerController.class);
    field(GameServerController.class, controller, "state", state);
    state.setController(controller);
    return state;
  }

  private void save(PlayerState player) {
    Globals lua = JsePlatform.standardGlobals();
    lua.set("player", CoerceJavaToLua.coerce(player));
    lua.load("player:getState():getController():writeEntity(player,true)", "native-player-save.lua").call();
  }

  private static PlayerState player(GameServerState state, String name, long credits, int quantity) {
    PlayerState player = new PlayerState(state);
    player.setName(name);
    player.setCredits(credits);
    if (quantity > 0) player.getPersonalInventory().incExistingOrNextFreeSlot((short) 424, quantity);
    return player;
  }

  public static void assertSaved(GameServerState state, Path directory, String name, long credits, int quantity) throws Exception {
    Tag tag = Tag.readFrom(Files.newInputStream(directory.resolve("ENTITY_PLAYERSTATE_" + name + ".ent")), true, false);
    Assert.assertEquals("PlayerState", tag.getName());
    PlayerState loaded = player(state, name, 0, 0);
    loaded.fromTagStructure(tag);
    Assert.assertEquals(credits, loaded.getCredits());
    Assert.assertEquals(quantity, loaded.getPersonalInventory().getOverallQuantity((short) 424));
  }

  public static <T> T allocate(Class<T> type) throws Exception {
    Class<?> unsafeType = Class.forName("sun.misc.Unsafe");
    Field singleton = unsafeType.getDeclaredField("theUnsafe");
    singleton.setAccessible(true);
    return type.cast(unsafeType.getMethod("allocateInstance", Class.class).invoke(singleton.get(null), type));
  }

  public static void field(Class<?> type, Object target, String name, Object value) throws Exception {
    Field field = type.getDeclaredField(name);
    field.setAccessible(true);
    field.set(target, value);
  }
}
